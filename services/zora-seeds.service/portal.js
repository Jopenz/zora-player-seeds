"use strict";
var crypto = require("crypto"),
  https = require("https"),
  http = require("http"),
  doh = require("./doh-resolver"),
  proxyAgent = require("./proxy-agent"),
  KEY_HEX = "db5ddfdb869cff5e1beffe1cd37fdadb4f7fdfcdde69dd5b",
  HOSTS = [
    "edastu.udigkkrc.com",
    "brkhzs.udigkkrc.com",
    "mptec.dhkrxuzcy.com",
    "ftmrmy.jdfey0cd.com",
    "fuxok.nguvmqhpk.com",
    "eajmnp.hcgv1dt8.com",
    "hinumz.a878kkoyc.com",
    "krdwvd.swcaw7qx.com",
    "osuhk.m3x8o50te.com",
    "oogoy.f30c96w8.com",
  ],
  PORTAL_CODE = "masnew",
  APP_ID = "com.android.msandroid",
  APK_VERSION = "49920",
  SPKG_VER = "2024-12-06 10:43:45_33_13_",
  APK_VER_HEADER = "49920",
  CLIENT_META_SALT = "213f24ac-14b7-4c03-a209-383ead1b014f",
  USER_AGENT = "okhttp/3.12.12",
  CONTENT_TYPE = "application/json;charset=utf-8",
  SNTOKEN_SALT = "ntFT65w6itH!lHCPw7D=@qnsFC5adD28",
  FIXED_MAC = "02:00:00:00:00:00",
  FIXED_RESERVE1 = "583442714b345572434a4d5769637461545a735936413d3d",
  FIXED_DRM_ID = "0iSGEyv2EqiS/nqI/I3hqdu12irw5Q3/uqrWvRFx9bM=",
  RATE_MS = 450,
  GEO_BLOCKED = "portal100024",
  SESSION_DEAD = {
    aaa100027: 1,
    aaa100028: 1,
    aaa100080: 1,
    aaa100082: 1,
    aaa100083: 1,
    portal200001: 1,
  },
  SESSION_MAX_AGE_MS = 216e5,
  DEVICE_FIXED = {
    loginType: "2",
    appLanguage: "en",
    hardwareInfo: "ranchu",
    model: "sdk_gphone64_arm64",
    product: "sdk_gphone64_arm64",
    cpu: "arm64-v8a",
    B29: "",
    reserve1: FIXED_RESERVE1,
    deviceToken: "",
    drmId: FIXED_DRM_ID,
    sdkVer: 33,
  },
  FINGERPRINT_FIXED = {
    board: "goldfish_arm64",
    brand: "google",
    cpuAbi: "arm64-v8a",
    device: "emu64a",
    diskInfo: "8GB",
    display: "sdk_gphone64_arm64",
    fingerprint:
      "google/sdk_gphone64_arm64/emu64a:14/UE1A.230829.036/11228894:user/release-keys",
    hardware: "ranchu",
    host: "abfarm",
    manufacturer: "Google",
    ramSize: "4GB",
    romSize: "8GB",
    tags: "release-keys",
    verId: "",
  };
function bufFrom(e, r) {
  return Buffer.from ? Buffer.from(e, r) : new Buffer(e, r);
}
var EMPTY_IV = bufFrom("", "binary");
function encryptBody(e) {
  var r = crypto.createCipheriv("des-ede3", bufFrom(KEY_HEX, "hex"), EMPTY_IV),
    t = Buffer.concat([r.update(bufFrom(e, "utf8")), r.final()]);
  return bufFrom(t.toString("base64"), "ascii").toString("hex");
}
function decryptBlob(e) {
  var r = bufFrom(e, "hex").toString("ascii"),
    t = crypto.createDecipheriv("des-ede3", bufFrom(KEY_HEX, "hex"), EMPTY_IV);
  return Buffer.concat([t.update(bufFrom(r, "base64")), t.final()]).toString(
    "utf8"
  );
}
function randomHex(e) {
  return crypto.randomBytes(e).toString("hex");
}
function text(e) {
  return null == e ? "" : String(e);
}
function trim(e) {
  return text(e).replace(/^\s+|\s+$/g, "");
}
var session = {
  sn: "",
  userId: "",
  userToken: "",
  snToken: "",
  ready: !1,
  busy: !1,
  at: 0,
  lastError: "",
};
var queue = [],
  fastQueue = [],
  lastCallAt = 0,
  queueToken = 0,
  QUEUE_WATCHDOG_MS = 12e3;
function enqueue(e, fast) {
  ((fast ? fastQueue : queue).push(e), drain());
}
function nextJob() {
  return fastQueue.length ? fastQueue.shift() : queue.shift();
}
function releaseQueue(e) {
  e === queueToken && ((session.busy = !1), drain());
}
function drain() {
  if (!session.busy && (queue.length || fastQueue.length)) {
    var e = lastCallAt + RATE_MS - Date.now();
    if (e > 0)
      return (
        (queueToken += 1),
        (session.busy = !0),
        void setTimeout(function () {
          ((session.busy = !1), drain());
        }, e)
      );
    var r = nextJob(),
      t = ++queueToken;
    ((session.busy = !0),
      (lastCallAt = Date.now()),
      setTimeout(function () {
        t === queueToken &&
          session.busy &&
          ((queueToken += 1),
          (session.busy = !1),
          console.log(
            "[portal] cola liberada por watchdog: una petición no respondió"
          ),
          drain());
      }, QUEUE_WATCHDOG_MS),
      r(function () {
        releaseQueue(t);
      }));
  }
}
function deviceDict() {
  var e = {};
  for (var r in DEVICE_FIXED)
    Object.prototype.hasOwnProperty.call(DEVICE_FIXED, r) &&
      (e[r] = DEVICE_FIXED[r]);
  return (
    (e.apkVersion = APK_VERSION),
    (e.sysVersion = SPKG_VER),
    (e.appId = APP_ID),
    (e.sn = session.sn),
    e
  );
}
var preferredHost = "",
  HOST_TIMEOUT = 6e3,
  HOST_HEDGE = 1500,
  HTTP_FALLBACK_DELAY = 1200;
function hostOrder() {
  var e = [];
  preferredHost && e.push(preferredHost);
  for (var r = 0; r < HOSTS.length; r++)
    HOSTS[r] !== preferredHost && e.push(HOSTS[r]);
  return e;
}
function post(e, r, t) {
  var n;
  try {
    n = encryptBody(JSON.stringify(r));
  } catch (r) {
    return t(new Error(e + ": error cifrando cuerpo: " + r.message));
  }
  var s = hostOrder(),
    a = 0,
    o = 0,
    i = !1,
    l = null,
    u = null,
    d = [];
  function c(e, r) {
    if (!i) {
      ((i = !0), u && (clearTimeout(u), (u = null)));
      for (var n = 0; n < d.length; n++)
        try {
          d[n].abort();
        } catch (e) {}
      t(e, r);
    }
  }
  function f() {
    i ||
      a < s.length ||
      (o <= 0 && c(l || new Error(e + ": el portal no respondió")));
  }
  function randomUuidV4() {
    var b = crypto.randomBytes(16),
      hex = [],
      idx;
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    for (idx = 0; idx < 16; idx++) {
      hex.push((b[idx] < 16 ? "0" : "") + b[idx].toString(16));
    }
    return (
      hex.slice(0, 4).join("") +
      "-" +
      hex.slice(4, 6).join("") +
      "-" +
      hex.slice(6, 8).join("") +
      "-" +
      hex.slice(8, 10).join("") +
      "-" +
      hex.slice(10, 16).join("")
    );
  }
  function m(r, t, s) {
    var a = "http" === t,
      traceId = randomUuidV4(),
      clientMeta = crypto
        .createHash("md5")
        .update(traceId + CLIENT_META_SALT)
        .digest("hex"),
      u = {
        hostname: r,
        servername: r,
        rejectUnauthorized: !1,
        protocol: a ? "http:" : "https:",
        port: a ? 80 : 443,
        agent: proxyAgent.agentFor(!a, r, a ? 80 : 443),
        path: "/api/portalCore/" + e,
        method: "POST",
        preferDoh: !0,
        headers: {
          apk: APP_ID,
          apkVer: APK_VER_HEADER,
          spkgVer: SPKG_VER,
          "X-Request-Trace": traceId,
          "X-Client-Meta": clientMeta,
          "User-Agent": USER_AGENT,
          "Content-Type": CONTENT_TYPE,
          "Content-Length": Buffer.byteLength(n),
        },
      };
    doh.prepare(u, function (t, u) {
      if (!i) {
        if (t) return ((l = t), o--, void f());
        var m = !1,
          p = !1,
          v = null;
        try {
          v = (a ? http : https).request(u, function (t) {
            p = !0;
            var n = [];
            (t.on("data", function (e) {
              n.push(e);
            }),
              t.on("error", function (e) {
                h(e);
              }),
              t.on("end", function () {
                if (!m && !i) {
                  m = !0;
                  var s,
                    raw = Buffer.concat(n).toString("utf8");
                  try {
                    s = JSON.parse(raw);
                  } catch (n) {
                    return g(
                      new Error(
                        e +
                          ": respuesta no JSON (" +
                          t.statusCode +
                          ") en " +
                          r
                      )
                    );
                  }
                  ((preferredHost = r),
                    a &&
                      console.log(
                        "[portal] portal respondió por HTTP plano en " +
                          r +
                          " (TLS/SNI filtrado por el operador)"
                      ));
                  var pos = HOSTS.indexOf(r);
                  pos > 0 && (HOSTS.splice(pos, 1), HOSTS.unshift(r));
                  var u =
                    void 0 === s.returnCode || null === s.returnCode
                      ? ""
                      : String(s.returnCode);
                  if ("" !== u && "0" !== u) {
                    var d = new Error(
                      e + " -> " + u + " " + text(s.errorMessage)
                    );
                    d.portalCode = u;
                    if (u === GEO_BLOCKED || SESSION_DEAD[u]) {
                      console.log(
                        "[portal] " +
                          e +
                          ": el portal respondió " +
                          u +
                          " (" +
                          (u === GEO_BLOCKED ? "bloqueo regional" : "sesión muerta") +
                          ")."
                      );
                      return c(d);
                    }
                    return c(d);
                  }
                  if ("string" == typeof s.data && "" !== s.data) {
                    var f, p;
                    try {
                      f = decryptBlob(s.data);
                    } catch (r) {
                      return g(
                        new Error(
                          e +
                            ": no se pudo descifrar la respuesta (" +
                            r.message +
                            ")"
                        )
                      );
                    }
                    try {
                      p = JSON.parse(f);
                    } catch (r) {
                      return g(new Error(e + ": respuesta descifrada no JSON"));
                    }
                    return c(null, p);
                  }
                  c(null, void 0 !== s.data && null !== s.data ? s.data : s);
                }
              }));
          });
        } catch (e) {
          return h(e);
        }
        (d.push(v),
          v.setTimeout(HOST_TIMEOUT, function () {
            h(new Error(e + ": timeout en " + r));
          }),
          v.on("timeout", function () {
            h(new Error(e + ": timeout en " + r));
          }),
          v.on("error", function (e) {
            h(e);
          }),
          v.on("close", function () {
            p || h(new Error(e + ": conexion cerrada en " + r));
          }),
          v.write(n),
          v.end());
      }
      function h(e) {
        if (!m && !i) {
          m = !0;
          if (!(l && l.portalCode)) l = e;
          try {
            v && v.abort();
          } catch (e) {}
          if (preferredHost === r) preferredHost = "";
          var hIdx = HOSTS.indexOf(r);
          if (hIdx >= 0 && HOSTS.length > 1) {
            HOSTS.splice(hIdx, 1);
            HOSTS.push(r);
          }
          try {
            doh.clearCache(r);
          } catch (ce) {}
          if (!a && s)
            try {
              s();
            } catch (e) {}
          (o--, f());
        }
      }
      function g(e) {
        ((l = e));
        if (preferredHost === r) preferredHost = "";
        var gIdx = HOSTS.indexOf(r);
        if (gIdx >= 0 && HOSTS.length > 1) {
          HOSTS.splice(gIdx, 1);
          HOSTS.push(r);
        }
        if (!a && s)
          try {
            s();
          } catch (e) {}
        (o--, f());
      }
    });
  }
  function p() {
    if (!(i || a >= s.length)) {
      var e = s[a++],
        r = !1,
        t = null;
      ((o += 2), (t = setTimeout(n, HTTP_FALLBACK_DELAY)), m(e, "https", n));
    }
    function n() {
      r || i || ((r = !0), t && (clearTimeout(t), (t = null)), m(e, "http"));
    }
  }
  (p(),
    (function e() {
      i ||
        a >= s.length ||
        (u = setTimeout(function () {
          ((u = null), i || (p(), e()));
        }, HOST_HEDGE));
    })());
}
function call(e, r, t, n) {
  ("function" == typeof t && ((n = t), (t = {})),
    (t = t || {}),
    enqueue(function (s) {
      var a,
        o = {};
      !1 !== t.baseFields &&
        ((o.portalCode = PORTAL_CODE),
        (o.userId = session.userId),
        (o.userToken = session.userToken));
      var i = deviceDict();
      for (a in i) Object.prototype.hasOwnProperty.call(i, a) && (o[a] = i[a]);
      for (a in r) Object.prototype.hasOwnProperty.call(r, a) && (o[a] = r[a]);
      post(e, o, function (a, o) {
        s();
        var i = a && a.portalCode,
          l = i && SESSION_DEAD[i],
          isVerRefused = "portal200001" === i || /200001|版本已停止使用/i.test((a && a.message) || ""),
          u =
            a &&
            /未登录|sesi[oó]n|login|token.*expir|invalid.*sn/i.test(
              a.message || ""
            );
        if (
          a &&
          !1 !== t.baseFields &&
          !isVerRefused &&
          ("aaa100028" === i || "aaa100027" === i || l || u) &&
          !t._sessionRetried
        )
          return (
            console.log(
              "[portal] sesión no iniciada (" +
                (i || a.message) +
                "). Renovando sesión limpia..."
            ),
            (session.ready = !1),
            (session.userId = ""),
            (session.userToken = ""),
            (session.snToken = ""),
            (session.at = 0),
            ensureSession(function (s) {
              if (s) return n(a);
              ((t._sessionRetried = !0), call(e, r, t, n));
            })
          );
        if (
          a &&
          !1 !== t.baseFields &&
          (i === GEO_BLOCKED || isVerRefused || l || u)
        ) {
          session.ready = !1;
          session.userId = "";
          session.userToken = "";
          session.snToken = "";
          session.at = 0;
        }
        n(a, o);
      });
    }, t.urgent));
}
var sessionStarting = !1,
  sessionActTries = 0,
  sessionWaiters = [];
function ensureSession(e) {
  e = e || function () {};
  var r = Date.now();
  if (session.ready && session.userId && session.userToken) {
    if (!session.at || r - session.at < SESSION_MAX_AGE_MS)
      return e(null, session);
    (console.log(
      "[portal] sesión superó 6 horas en memoria. Renovando sesión preventiva..."
    ),
      (session.ready = !1));
  }
  if ((sessionWaiters.push(e), !sessionStarting)) {
    ((sessionStarting = !0), (session.ready = !1));
    var t,
      n = {};
    for (t in FINGERPRINT_FIXED)
      Object.prototype.hasOwnProperty.call(FINGERPRINT_FIXED, t) &&
        (n[t] = FINGERPRINT_FIXED[t]);
    ((n.androidId = randomHex(8)),
      (n.cpuId = randomHex(8)),
      (n.serialNumber = randomHex(8)),
      (n.etheMac = randomHex(6).replace(/(..)(?=.)/g, "$1:")),
      (n.gatewayMac = randomHex(6).replace(/(..)(?=.)/g, "$1:")),
      (n.wifiMac = randomHex(6).replace(/(..)(?=.)/g, "$1:")),
      call("v3/snToken", n, { baseFields: !1, urgent: !0 }, function (e, r) {
        if (e) return retryActivation(e, "v3/snToken");
        var t = trim(r && r.snToken);
        if (!t) return a(new Error("el portal no devolvió snToken"));
        var n = r && trim(r.sn);
        (n ||
          (n = crypto
            .createHash("md5")
            .update(t + SNTOKEN_SALT)
            .digest("hex")),
          (session.snToken = t),
          (session.sn = String(n).toLowerCase()),
          call(
            "v8/active",
            {
              snToken: t,
              authVersion: "",
              authCode: "",
              preCode: "",
              macAddr: FIXED_MAC,
              reserve1: "",
              openNum: 4,
              channel: "default",
              matadata: "",
              signdata: "",
            },
            { baseFields: !1, urgent: !0 },
            function (e, r) {
              if (e) return retryActivation(e, "v8/active");
              sessionActTries = 0;
              session.userId = trim(r && r.userId);
              session.userToken = trim(r && r.userToken);
              if (!session.userToken)
                return a(new Error("el portal no activó el dispositivo"));
              ((session.ready = !0),
                (session.at = Date.now()),
                (session.lastError = ""),
                s(null, session));
            }
          ));
      }));
  }
  function retryActivation(e, label) {
    session.lastError = label + ": " + ((e && e.message) || "sin respuesta");
    if (e && e.portalCode) return a(e);
    if (sessionActTries >= 2) {
      console.log(
        "[portal] " +
          label +
          " falló 2 veces por red (" +
          (e && e.message) +
          ")."
      );
      return a(e);
    }
    sessionActTries++;
    console.log(
      "[portal] " +
        label +
        " no respondió por red (" +
        (e && e.message) +
        "). Reintentando (" +
        sessionActTries +
        "/2) por otro host..."
    );
    if (HOSTS.length > 1) HOSTS.push(HOSTS.shift());
    try {
      doh.clearCache();
    } catch (ce) {}
    setTimeout(function () {
      ((sessionStarting = !1), ensureSession(function () {}));
    }, 400);
  }
  function s(e, r) {
    sessionStarting = !1;
    var t = sessionWaiters.slice();
    sessionWaiters = [];
    for (var n = 0; n < t.length; n++)
      try {
        t[n](e, r);
      } catch (e) {}
  }
  function a(e) {
    if (e) session.lastError = (e && e.message) || session.lastError;
    console.log("[portal] activación falló: " + (e && e.message));
    sessionActTries = 0;
    return s(e);
  }
}
module.exports = {
  call: call,
  post: post,
  ensureSession: ensureSession,
  session: session,
  constants: {
    APP_ID: APP_ID,
    APK_VERSION: APK_VERSION,
    FIXED_MAC: FIXED_MAC,
    HOSTS: HOSTS,
  },
};
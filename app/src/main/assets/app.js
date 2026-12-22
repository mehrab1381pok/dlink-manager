/*
 * D-Link DWR-930M Modern Persian RTL Manager
 * Exact API mapped from firmware web UI dump (JSONP/XML variant).
 * No real user credentials, IMEI, MAC, SSID, or IP addresses are hardcoded.
 */
(function () {
  "use strict";

  const hasNative = typeof window.AndroidBridge !== "undefined";
  const pendingCallbacks = {};
  let cbCounter = 1;

  window.__onNativeResponse = function (id, jsonStr) {
    const resolver = pendingCallbacks[id];
    if (!resolver) return;
    delete pendingCallbacks[id];
    try {
      resolver(JSON.parse(jsonStr));
    } catch (e) {
      resolver({ ok: false, status: 0, error: "خطا در پردازش پاسخ مودم" });
    }
  };

  function nativeRequest(method, path, paramsObj, timeoutMs) {
    if (!hasNative) {
      return Promise.resolve({ ok: false, status: 0, error: "حالت مرورگر (از پیش‌نمایش آفلاین استفاده کنید)" });
    }
    return new Promise((resolve) => {
      const id = "cb_" + (cbCounter++);
      pendingCallbacks[id] = resolve;
      const q = paramsObj ? JSON.stringify(paramsObj) : "{}";
      window.AndroidBridge.request(id, method, path, q, timeoutMs || 10000);
    });
  }

  function nativeRequestRaw(pathAndQuery, timeoutMs) {
    if (!hasNative) {
      return Promise.resolve({ ok: false, status: 0, error: "حالت مرورگر (از پیش‌نمایش آفلاین استفاده کنید)" });
    }
    return new Promise((resolve) => {
      const id = "cb_" + (cbCounter++);
      pendingCallbacks[id] = resolve;
      window.AndroidBridge.requestRaw(id, pathAndQuery, timeoutMs || 10000);
    });
  }

  // App state
  const state = {
    demo: false,
    theme: "dark",
    modemIp: "192.168.0.1",
    tab: "dashboard",
    subPage: null,
    smsPage: 1,
    pbPage: 1,
    xmlNames: {
      dashboard: "dashboard",
      devices: "connected_device",
      internet: "internetconn",
      apn: "apn_settings",
      traffic: "traffic_stats",
      datausage: "data_usage",
      wifi: "uapxb_wlan_security_settings",
      macfilter: "wlan_mac_filter",
      dhcp: "dhcp_settings",
      softtool: "soft_tool",
      reboot: "reboot_router",
      poweroff: "poweroff_router",
      recovery: "recovery_system"
    },
    demoData: {
      dashboard: {
        imei: "000000000000000",
        ipAddress: "10.0.0.25",
        networkmask: "255.255.255.0",
        macAddress: "00:00:00:00:00:01",
        batteryPercent: "78%",
        dashSinr: "14 dB",
        dashBand: "B3 (1800 MHz)",
        dashIccid: "8998000000000000000",
        functionTimes: "02:14:38",
        strengthDbm: "-79 dBm",
        networkType: "Demo 4G LTE",
        wifisafetype: "WPA2-PSK",
        wifihotname: "DEMO-4G-WiFi",
        imsi: "000000000000000",
        swVersion: "DWR-930M_DEMO_1.0",
        hwVersion: "B1",
        hotcount: "2"
      },
      devices: [
        { name: "دستگاه ۱", ip: "192.168.0.101", mac: "00:00:00:00:00:11", connType: "Wi-Fi", blocked: "0", connTime: "01:12:04" },
        { name: "دستگاه ۲", ip: "192.168.0.102", mac: "00:00:00:00:00:12", connType: "Wi-Fi", blocked: "0", connTime: "00:24:51" }
      ],
      wifi: {
        ssid: "DEMO-4G-WiFi",
        password: "DemoPassword123",
        maxnum: "8",
        iswifihot: "1",
        wifitype: "0",
        bandtype: "0",
        isHide: false,
        isClose: false
      },
      internet: { isRoaming: false, isDataOpen: true, netType: "0" },
      traffic: { down: "420 MB", up: "85 MB", total: "505 MB", speed: "4.2 Mbps" },
      datausage: { dataLimit: true, totalUsed: "505 MB", allowanceData: "20 GB" },
      apn: { name: "Demo APN", apn: "internet", user: "", pass: "", mcc: "432", mnc: "00", authType: "0", protocol: "IPv4" },
      dhcp: { ip: "192.168.0.1", start: "192.168.0.100", end: "192.168.0.199" },
      sms: [
        { messageid: 1, classid: 0, phoneNumber: "09000000001", smsContent: "این یک پیامک آزمایشی در حالت پیش‌نمایش آفلاین است.", smsDate: "2026-12-22 10:15" },
        { messageid: 2, classid: 1, phoneNumber: "OPERATOR", smsContent: "بسته اینترنت آزمایشی شما فعال شد.", smsDate: "2026-12-21 18:40" }
      ],
      contacts: [
        { contactid: 1, classid: 0, name: "پشتیبانی آزمایشی", phoneNumber: "09000000000" },
        { contactid: 2, classid: 1, name: "شماره نمونه", phoneNumber: "09000000002" }
      ]
    }
  };

  // Helpers
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
  }

  function confirmModal(title, message, onConfirm) {
    $("modal-title").textContent = title;
    $("modal-message").textContent = message;
    $("modal-backdrop").classList.remove("hidden");
    const close = () => $("modal-backdrop").classList.add("hidden");
    $("modal-cancel").onclick = close;
    $("modal-confirm").onclick = () => {
      close();
      onConfirm();
    };
  }

  function parseJsonSafe(str) {
    if (!str) return null;
    try { return JSON.parse(str); } catch (_) {}
    // Fallback for unquoted/relaxed JSONP objects like ({state:1})
    try {
      const cleaned = String(str).trim().replace(/^["']|["']$/g, "");
      return JSON.parse(cleaned);
    } catch (_) {
      return null;
    }
  }

  function parseXmlString(str) {
    if (!str) return null;
    let s = String(str).trim();
    // Handle JSON-wrapped XML strings returned by jsonp_* endpoints
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      try { s = JSON.parse(s); } catch (_) { s = s.slice(1, -1); }
    }
    try {
      const obj = JSON.parse(s);
      if (obj && typeof obj.xml === "string") s = obj.xml;
      else if (obj && typeof obj.data === "string" && obj.data.includes("<")) s = obj.data;
    } catch (_) {}
    const parser = new DOMParser();
    const doc = parser.parseFromString(s, "text/xml");
    if (doc.querySelector("parsererror")) return null;
    return doc;
  }

  function xmlText(doc, tag) {
    if (!doc) return "";
    const el = doc.querySelector(tag);
    return el ? el.textContent.trim() : "";
  }

  function dbmToBars(dbmStr) {
    const n = parseInt(String(dbmStr).replace(/[^\d-]/g, ""), 10);
    if (isNaN(n)) return 3;
    if (n >= -65) return 5;
    if (n >= -75) return 4;
    if (n >= -85) return 3;
    if (n >= -95) return 2;
    if (n >= -110) return 1;
    return 0;
  }

  function decodeWifiField(val) {
    return String(val || "").replace(/0x92/g, "<").replace(/0x93/g, ">");
  }

  function renderSignalBars(count) {
    let html = '<div class="signal-wrap" aria-label="قدرت آنتن">';
    for (let i = 1; i <= 5; i++) {
      html += `<span class="signal-bar${i <= count ? " active" : ""}"></span>`;
    }
    return html + "</div>";
  }

  // Exact DWR-930M API calls
  async function loadUiMenuXmlNames() {
    const res = await nativeRequest("GET", "xml/ui_mifi.xml?webroot=true", {}, 6000);
    if (!res.ok) return;
    const doc = parseXmlString(res.raw || res.body);
    if (!doc) return;
    doc.querySelectorAll("Tab").forEach((tab) => {
      const impl = tab.getAttribute("implFunction") || "";
      const xname = tab.getAttribute("xmlName") || "";
      if (impl === "objdashboard" && xname) state.xmlNames.dashboard = xname;
    });
    doc.querySelectorAll("Menu").forEach((m) => {
      const impl = m.getAttribute("implFunction") || "";
      const xname = m.getAttribute("xmlName") || "";
      if (!xname || xname === "temp") return;
      if (impl === "objConnectedDev") state.xmlNames.devices = xname;
      else if (impl === "myobjInternetConn") state.xmlNames.internet = xname;
      else if (impl === "myobjApnSetting") state.xmlNames.apn = xname;
      else if (impl === "myobjTrafficStats") state.xmlNames.traffic = xname;
      else if (impl === "objDataUsageSetting") state.xmlNames.datausage = xname;
      else if (impl === "myobjWire_Sec") state.xmlNames.wifi = xname;
      else if (impl === "objWMAC_Filters") state.xmlNames.macfilter = xname;
      else if (impl === "myobjDHCP_Settings") state.xmlNames.dhcp = xname;
      else if (impl === "objSoftTool") state.xmlNames.softtool = xname;
      else if (impl === "objReboot") state.xmlNames.reboot = xname;
      else if (impl === "objPowerOffRouter") state.xmlNames.poweroff = xname;
    });
  }

  async function callJsonpXml(xmlName) {
    const res = await nativeRequest("GET", "jsonp_" + xmlName, {}, 9000);
    if (!res.ok) throw new Error(res.error || "عدم دریافت پاسخ از مودم");
    const doc = parseXmlString(res.body || res.raw);
    if (doc) return { xml: doc, raw: res.body || res.raw };
    const json = parseJsonSafe(res.body);
    return { json, raw: res.body || res.raw };
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    if (hasNative) {
      window.AndroidBridge.saveConfig(JSON.stringify({ theme }));
    }
  }

  // Login & Logout
  async function handleLogin() {
    const ip = $("login-ip").value.trim() || "192.168.0.1";
    const user = $("login-user").value.trim() || "admin";
    const pass = $("login-pass").value;
    const savePass = $("login-save-pass").checked;

    $("login-error").classList.add("hidden");
    state.modemIp = ip;
    if (hasNative) {
      window.AndroidBridge.saveConfig(JSON.stringify({
        modemIp: ip,
        savePassword: savePass,
        savedUsername: user,
        savedPassword: pass
      }));
      window.AndroidBridge.setCredentials(user, pass);
    }

    $("btn-login").disabled = true;
    $("btn-login").textContent = "در حال اتصال...";

    try {
      const loginParam = JSON.stringify({ username: user, password: pass });
      const res = await nativeRequest("GET", "adminLogin", { loginparam: loginParam }, 9000);
      if (!res.ok) {
        throw new Error(res.error || "خطا در برقراری ارتباط با مودم (" + ip + ")");
      }
      const data = parseJsonSafe(res.body) || {};
      if (data.token && hasNative) {
        window.AndroidBridge.setSessionToken(String(data.token));
      }
      if (data.state === 0 || data.state === "0" || data.state === false) {
        throw new Error("نام کاربری یا رمز عبور اشتباه است.");
      }

      state.demo = false;
      $("demo-pill").classList.add("hidden");
      $("topbar-sub").textContent = "متصل به " + ip;
      await loadUiMenuXmlNames();
      enterApp();
    } catch (e) {
      $("login-error").textContent = e.message || "اتصال به مودم ناموفق بود.";
      $("login-error").classList.remove("hidden");
    } finally {
      $("btn-login").disabled = false;
      $("btn-login").textContent = "ورود به مودم";
    }
  }

  function enterDemoMode() {
    state.demo = true;
    $("demo-pill").classList.remove("hidden");
    $("topbar-sub").textContent = "پیش‌نمایش آفلاین با داده نمونه";
    enterApp();
  }

  function enterApp() {
    $("view-login").classList.add("hidden");
    $("view-app").classList.remove("hidden");
    navigateTab("dashboard");
  }

  async function doLogout() {
    if (!state.demo) {
      await nativeRequest("GET", "xml_action.cgi?Action=logout", {}, 5000);
      if (hasNative) window.AndroidBridge.clearSession();
    }
    state.demo = false;
    state.subPage = null;
    $("view-app").classList.add("hidden");
    $("view-login").classList.remove("hidden");
    toast("از مودم خارج شدید.");
  }

  // Navigation
  const tabTitles = {
    dashboard: "داشبورد",
    sms: "پیامک‌ها",
    ussd: "کد دستوری USSD",
    wifi: "تنظیمات وای‌فای",
    more: "امکانات و تنظیمات",
    devices: "دستگاه‌های متصل",
    internet: "اینترنت و APN",
    traffic: "مصرف داده و ترافیک",
    network: "شبکه و اپراتور",
    pin: "تنظیمات PIN سیم‌کارت",
    phonebook: "دفترچه تلفن",
    router: "تنظیمات روتر و سیستم"
  };

  function navigateTab(tab) {
    state.tab = tab;
    state.subPage = null;
    document.querySelectorAll(".nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    $("btn-back-sub").classList.add("hidden");
    $("topbar-title").textContent = tabTitles[tab] || "مدیریت مودم";
    renderCurrent();
  }

  function openSubPage(page) {
    state.subPage = page;
    $("btn-back-sub").classList.remove("hidden");
    $("topbar-title").textContent = tabTitles[page] || page;
    renderCurrent();
  }

  window.__handleBack = function () {
    if ($("modal-backdrop") && !$("modal-backdrop").classList.contains("hidden")) {
      $("modal-backdrop").classList.add("hidden");
      return true;
    }
    if (state.subPage) {
      navigateTab("more");
      return true;
    }
    if (!$("view-app").classList.contains("hidden") && state.tab !== "dashboard") {
      navigateTab("dashboard");
      return true;
    }
    return false;
  };

  async function renderCurrent() {
    const view = state.subPage || state.tab;
    const container = $("content");
    container.innerHTML = '<div class="card" style="text-align:center;color:var(--muted)">در حال بارگذاری...</div>';
    try {
      switch (view) {
        case "dashboard": await renderDashboard(container); break;
        case "sms": await renderSms(container); break;
        case "ussd": renderUssd(container); break;
        case "wifi": await renderWifi(container); break;
        case "more": renderMore(container); break;
        case "devices": await renderDevices(container); break;
        case "internet": await renderInternet(container); break;
        case "traffic": await renderTraffic(container); break;
        case "network": renderNetwork(container); break;
        case "pin": await renderPin(container); break;
        case "phonebook": await renderPhonebook(container); break;
        case "router": await renderRouter(container); break;
      }
    } catch (e) {
      container.innerHTML = `<div class="card"><div class="error-text">${escapeHtml(e.message || "خطا در دریافت اطلاعات")}</div><button class="btn btn-primary mt-12" onclick="window.__refreshView()">تلاش مجدد</button></div>`;
    }
  }
  window.__refreshView = renderCurrent;

  // 1. Dashboard
  async function renderDashboard(el) {
    let d;
    if (state.demo) {
      d = state.demoData.dashboard;
    } else {
      const { xml } = await callJsonpXml(state.xmlNames.dashboard);
      d = {
        imei: xmlText(xml, "imei"),
        ipAddress: xmlText(xml, "ipAddress"),
        networkmask: xmlText(xml, "networkmask"),
        macAddress: xmlText(xml, "macAddress"),
        batteryPercent: xmlText(xml, "batteryPercent"),
        dashSinr: xmlText(xml, "dashSinr"),
        dashBand: xmlText(xml, "dashBand"),
        dashIccid: xmlText(xml, "dashIccid"),
        functionTimes: xmlText(xml, "functionTimes"),
        strengthDbm: xmlText(xml, "strengthDbm"),
        networkType: xmlText(xml, "networkType"),
        wifisafetype: xmlText(xml, "wifisafetype"),
        wifihotname: xmlText(xml, "wifihotname"),
        imsi: xmlText(xml, "imsi"),
        swVersion: xmlText(xml, "swVersion"),
        hwVersion: xmlText(xml, "hwVersion"),
        hotcount: xmlText(xml, "hotcount")
      };
    }
    const bars = dbmToBars(d.strengthDbm);
    el.innerHTML = `
      <div class="card hero-card">
        <div class="card-title">
          <span>${escapeHtml(d.networkType || "شبکه موبایل")}</span>
          ${renderSignalBars(bars)}
        </div>
        <div class="grid-2">
          <div class="stat-box">
            <div class="stat-label">دستگاه‌های متصل</div>
            <div class="stat-value">${escapeHtml(d.hotcount || "0")}</div>
          </div>
          <div class="stat-box">
            <div class="stat-label">شارژ باتری</div>
            <div class="stat-value ltr">${escapeHtml(d.batteryPercent || "—")}</div>
          </div>
          <div class="stat-box">
            <div class="stat-label">قدرت سیگنال</div>
            <div class="stat-value ltr">${escapeHtml(d.strengthDbm || "—")}</div>
          </div>
          <div class="stat-box">
            <div class="stat-label">مدت روشن بودن</div>
            <div class="stat-value ltr">${escapeHtml(d.functionTimes || "—")}</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>وضعیت وای‌فای</span></div>
        <div class="kv-row"><span class="kv-key">نام شبکه (SSID)</span><span class="kv-val ltr">${escapeHtml(d.wifihotname || "—")}</span></div>
        <div class="kv-row"><span class="kv-key">نوع امنیت</span><span class="kv-val ltr">${escapeHtml(d.wifisafetype || "—")}</span></div>
      </div>

      <div class="card">
        <div class="card-title"><span>اطلاعات روتر و شبکه</span></div>
        <div class="kv-row"><span class="kv-key">WAN IP</span><span class="kv-val ltr">${escapeHtml(d.ipAddress || "—")}</span></div>
        <div class="kv-row"><span class="kv-key">Subnet Mask</span><span class="kv-val ltr">${escapeHtml(d.networkmask || "—")}</span></div>
        <div class="kv-row"><span class="kv-key">آدرس MAC</span><span class="kv-val ltr">${escapeHtml(d.macAddress || "—")}</span></div>
        <div class="kv-row"><span class="kv-key">IMEI</span><span class="kv-val ltr">${escapeHtml(d.imei || "—")}</span></div>
        <div class="kv-row"><span class="kv-key">باند / SINR</span><span class="kv-val ltr">${escapeHtml((d.dashBand || "—") + (d.dashSinr ? " | " + d.dashSinr : ""))}</span></div>
        <div class="kv-row"><span class="kv-key">نسخه نرم‌افزار</span><span class="kv-val ltr">${escapeHtml(d.swVersion || "—")}</span></div>
        <div class="kv-row"><span class="kv-key">نسخه سخت‌افزار</span><span class="kv-val ltr">${escapeHtml(d.hwVersion || "—")}</span></div>
      </div>
    `;
  }

  // 2. SMS
  async function renderSms(el) {
    let list = [];
    let totalPage = 1;
    let totalRecords = 0;

    if (state.demo) {
      list = state.demoData.sms;
      totalRecords = list.length;
    } else {
      const res = await nativeRequest("GET", "PageList", { pageIndex: state.smsPage }, 8000);
      if (!res.ok) throw new Error(res.error || "خطا در دریافت پیامک‌ها");
      const obj = parseJsonSafe(res.body) || {};
      list = Array.isArray(obj.data) ? obj.data : [];
      totalPage = obj.totalPage || 1;
      totalRecords = obj.totalRecords || list.length;
    }

    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>ارسال پیامک جدید</span></div>
        <div class="form-group">
          <label for="sms-to">شماره گیرنده</label>
          <input id="sms-to" type="text" dir="ltr" placeholder="09xxxxxxxxx" />
        </div>
        <div class="form-group">
          <label for="sms-body">متن پیام</label>
          <textarea id="sms-body" rows="3" placeholder="متن پیامک را بنویسید..."></textarea>
        </div>
        <button id="btn-sms-send" class="btn btn-primary btn-block">ارسال پیامک</button>
      </div>

      <div class="card">
        <div class="card-title">
          <span>صندوق پیامک‌ها (${totalRecords})</span>
          <span style="font-size:11px;color:var(--muted)">صفحه ${state.smsPage} از ${totalPage}</span>
        </div>
        ${list.length === 0 ? '<div style="color:var(--muted);text-align:center;padding:12px">پیامکی وجود ندارد.</div>' : list.map((item) => `
          <div class="list-item">
            <div class="list-item-main">
              <div class="list-item-title ltr">${escapeHtml(item.phoneNumber || "ناشناس")}</div>
              <div class="list-item-sub" style="color:var(--text)">${escapeHtml(item.smsContent || "")}</div>
              <div class="list-item-sub ltr">${escapeHtml(item.smsDate || "")}</div>
            </div>
            <button class="btn btn-danger btn-sm" data-del-sms="${escapeHtml(item.messageid)}">حذف</button>
          </div>
        `).join("")}
        ${totalPage > 1 ? `
          <div class="chip-row mt-12">
            <button class="btn btn-ghost btn-sm" id="sms-prev" ${state.smsPage <= 1 ? "disabled" : ""}>قبلی</button>
            <button class="btn btn-ghost btn-sm" id="sms-next" ${state.smsPage >= totalPage ? "disabled" : ""}>بعدی</button>
          </div>` : ""}
      </div>
    `;

    $("btn-sms-send").onclick = async () => {
      const pnumber = $("sms-to").value.trim();
      const content = $("sms-body").value.trim();
      if (!pnumber || !content) return toast("شماره و متن پیامک را وارد کنید.");
      if (state.demo) {
        state.demoData.sms.unshift({
          messageid: Date.now(),
          classid: state.demoData.sms.length,
          phoneNumber: pnumber,
          smsContent: content,
          smsDate: "همین الان"
        });
        toast("پیامک (آزمایشی) ثبت شد.");
        return renderSms(el);
      }
      const rowdata = JSON.stringify({ pnumber, content });
      const res = await nativeRequestRaw("PostMessageList?MessageList=" + encodeURIComponent(rowdata), 10000);
      const obj = parseJsonSafe(res.body) || {};
      if (obj.state == 1) {
        toast("در حال ارسال پیامک...");
        pollEndpoint("messageback", (p) => {
          if (String(p.state) === "1") { toast("پیامک با موفقیت ارسال شد."); return true; }
          if (String(p.state) === "0") { toast("ارسال پیامک ناموفق بود."); return true; }
          return false;
        }, 6, 3000);
        $("sms-body").value = "";
      } else {
        toast("خطا در ارسال پیامک یا شماره نامعتبر است.");
      }
    };

    el.querySelectorAll("[data-del-sms]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-del-sms");
        confirmModal("حذف پیامک", "آیا از حذف این پیامک مطمئن هستید؟", async () => {
          if (state.demo) {
            state.demoData.sms = state.demoData.sms.filter((s) => String(s.messageid) !== String(id));
            toast("پیامک حذف شد.");
            return renderSms(el);
          }
          const deleList = JSON.stringify([{ id: Number(id), curpage: state.smsPage }]);
          await nativeRequest("GET", "DeleteList", { deleList }, 8000);
          toast("درخواست حذف انجام شد.");
          renderSms(el);
        });
      };
    });

    if ($("sms-prev")) $("sms-prev").onclick = () => { state.smsPage--; renderSms(el); };
    if ($("sms-next")) $("sms-next").onclick = () => { state.smsPage++; renderSms(el); };
  }

  function pollEndpoint(endpoint, checker, maxTries, intervalMs) {
    let tries = 0;
    const timer = setInterval(async () => {
      tries++;
      try {
        const res = await nativeRequest("GET", endpoint, {}, 6000);
        const obj = parseJsonSafe(res.body) || {};
        if (checker(obj) || tries >= maxTries) {
          clearInterval(timer);
        }
      } catch (_) {
        if (tries >= maxTries) clearInterval(timer);
      }
    }, intervalMs);
  }

  // 3. USSD
  function renderUssd(el) {
    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>ارسال کد دستوری USSD</span></div>
        <div class="form-group">
          <label for="ussd-code">کد دستوری</label>
          <input id="ussd-code" type="text" dir="ltr" placeholder="*140#" />
        </div>
        <div class="chip-row mb-8">
          <button class="chip" data-ussd="*140#">*140#</button>
          <button class="chip" data-ussd="*100#">*100#</button>
          <button class="chip" data-ussd="*555#">*555#</button>
          <button class="chip" data-ussd="*720#">*720#</button>
        </div>
        <button id="btn-ussd-send" class="btn btn-primary btn-block mt-12">ارسال کد</button>
      </div>
      <div class="card">
        <div class="card-title"><span>پاسخ اپراتور</span></div>
        <div id="ussd-result" class="ussd-box">هنوز کدی ارسال نشده است.</div>
      </div>
    `;
    el.querySelectorAll("[data-ussd]").forEach((c) => {
      c.onclick = () => { $("ussd-code").value = c.getAttribute("data-ussd"); };
    });
    $("btn-ussd-send").onclick = async () => {
      const code = $("ussd-code").value.trim();
      if (!code) return toast("کد USSD را وارد کنید.");
      $("ussd-result").textContent = "در حال دریافت پاسخ از اپراتور...";
      if (state.demo) {
        setTimeout(() => {
          $("ussd-result").textContent = `پاسخ آزمایشی برای ${code}:\nاعتبار باقی‌مانده: ۱۲,۵۰۰ تومان\nبسته اینترنت: ۴.۵ گیگابایت`;
        }, 500);
        return;
      }
      const encoded = code.replace(/#/g, "%23");
      const paramStr = `{"ussdnumber":"${encoded}"}`;
      const res = await nativeRequestRaw("ussd?ussdparam=" + paramStr, 10000);
      const obj = parseJsonSafe(res.body) || {};
      if (obj.state == 1) {
        pollEndpoint("ussdback", (p) => {
          if (p.state && String(p.state).trim() !== "") {
            $("ussd-result").textContent = String(p.state);
            return true;
          }
          return false;
        }, 10, 2500);
      } else {
        $("ussd-result").textContent = "ارسال کد USSD ناموفق بود.";
      }
    };
  }

  // 4. Wi-Fi (Exact quirk: <m__ip> = SSID, <mac__address> = password)
  async function renderWifi(el) {
    let w;
    if (state.demo) {
      w = state.demoData.wifi;
    } else {
      const { xml } = await callJsonpXml(state.xmlNames.wifi);
      w = {
        ssid: decodeWifiField(xmlText(xml, "m__ip")),
        password: decodeWifiField(xmlText(xml, "mac__address")),
        maxnum: xmlText(xml, "maxnum") || "8",
        iswifihot: xmlText(xml, "iswifihot") || "1",
        wifitype: xmlText(xml, "wifitype") || "0",
        bandtype: xmlText(xml, "bandtype") || "0",
        isHide: xmlText(xml, "isHide") === "true",
        isClose: xmlText(xml, "isClose") === "true"
      };
    }

    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>تنظیمات وای‌فای مودم</span></div>
        <div class="form-group">
          <label for="wifi-ssid">نام شبکه (SSID)</label>
          <input id="wifi-ssid" type="text" dir="ltr" value="${escapeHtml(w.ssid)}" maxlength="32" />
        </div>
        <div class="form-group">
          <label for="wifi-pass">رمز عبور وای‌فای (حداقل ۸ کاراکتر)</label>
          <div class="input-with-btn">
            <input id="wifi-pass" type="password" dir="ltr" value="${escapeHtml(w.password)}" maxlength="60" />
            <button type="button" class="icon-btn" id="toggle-wifi-pass">👁</button>
          </div>
        </div>
        <div class="grid-2">
          <div class="form-group">
            <label for="wifi-max">حداکثر دستگاه متصل</label>
            <input id="wifi-max" type="number" min="1" max="16" value="${escapeHtml(w.maxnum)}" />
          </div>
          <div class="form-group">
            <label for="wifi-band">باند فرکانس</label>
            <select id="wifi-band">
              <option value="0" ${w.bandtype === "0" ? "selected" : ""}>2.4GHz</option>
              <option value="1" ${w.bandtype === "1" ? "selected" : ""}>5GHz</option>
            </select>
          </div>
        </div>
        <label class="switch-row">
          <span>مخفی کردن نام شبکه (Hidden SSID)</span>
          <input id="wifi-hide" type="checkbox" class="toggle" ${w.isHide ? "checked" : ""} />
        </label>
        <label class="switch-row">
          <span>خاموش کردن وای‌فای</span>
          <input id="wifi-close" type="checkbox" class="toggle" ${w.isClose ? "checked" : ""} />
        </label>
        <button id="btn-wifi-save" class="btn btn-primary btn-block mt-12">ذخیره تنظیمات وای‌فای</button>
      </div>
    `;

    $("toggle-wifi-pass").onclick = () => {
      const inp = $("wifi-pass");
      inp.type = inp.type === "password" ? "text" : "password";
    };

    $("btn-wifi-save").onclick = async () => {
      const useid = $("wifi-ssid").value.trim();
      const passwd = $("wifi-pass").value;
      const maxcount = String($("wifi-max").value || "8");
      const bandtype = $("wifi-band").value;
      const isHide = $("wifi-hide").checked;
      const isClose = $("wifi-close").checked;

      if (useid.length < 1 || useid.length > 32) return toast("نام شبکه باید بین ۱ تا ۳۲ کاراکتر باشد.");
      if (passwd.length < 8 || passwd.length > 60) return toast("رمز وای‌فای باید بین ۸ تا ۶۰ کاراکتر باشد.");

      if (state.demo) {
        state.demoData.wifi = { ssid: useid, password: passwd, maxnum: maxcount, iswifihot: "1", wifitype: "0", bandtype, isHide, isClose };
        return toast("تنظیمات وای‌فای (آزمایشی) ذخیره شد.");
      }

      const param = {
        username: useid,
        password: passwd,
        maxcount,
        iswifihot: w.iswifihot,
        wifitype: "0",
        bandtype,
        isHide: String(isHide),
        isClose: String(isClose)
      };
      const res = await nativeRequest("GET", "changeWifi", { wifiparam: JSON.stringify(param) }, 10000);
      const obj = parseJsonSafe(res.body) || {};
      toast(obj.state == 1 ? "تنظیمات وای‌فای با موفقیت ذخیره شد." : "خطا در ذخیره تنظیمات وای‌فای.");
    };
  }

  // 5. More Menu
  function renderMore(el) {
    const items = [
      { id: "devices", title: "دستگاه‌های متصل", sub: "لیست IP، MAC و زمان اتصال" },
      { id: "internet", title: "اینترنت و APN", sub: "دیتای موبایل، رومینگ و تنظیمات APN" },
      { id: "traffic", title: "مصرف داده و ترافیک", sub: "حجم مصرف‌شده، محدودیت و ریست ترافیک" },
      { id: "network", title: "شبکه و اپراتور", sub: "تنظیم حالت 2G/3G/4G/Auto و اپراتور" },
      { id: "pin", title: "تنظیمات PIN سیم‌کارت", sub: "بررسی وضعیت سیم‌کارت و ارسال PIN" },
      { id: "phonebook", title: "دفترچه تلفن", sub: "مشاهده، افزودن و حذف مخاطبین سیم‌کارت" },
      { id: "router", title: "تنظیمات روتر و سیستم", sub: "DHCP، تغییر رمز ادمین، ریستارت، خاموش کردن و آی‌پی مودم" }
    ];
    el.innerHTML = items.map((i) => `
      <button class="menu-tile" data-open-sub="${i.id}">
        <div>${i.title}<small>${i.sub}</small></div>
        <span style="color:var(--muted)">‹</span>
      </button>
    `).join("") + `
      <button class="btn btn-danger btn-block mt-12" id="btn-logout">خروج از حساب مودم</button>
    `;
    el.querySelectorAll("[data-open-sub]").forEach((b) => {
      b.onclick = () => openSubPage(b.getAttribute("data-open-sub"));
    });
    $("btn-logout").onclick = doLogout;
  }

  // Sub-pages
  async function renderDevices(el) {
    let items = [];
    if (state.demo) {
      items = state.demoData.devices;
    } else {
      const { xml } = await callJsonpXml(state.xmlNames.devices);
      xml.querySelectorAll("Item").forEach((node, idx) => {
        items.push({
          name: "دستگاه " + (idx + 1),
          ip: node.querySelector("m__ip")?.textContent?.trim() || "—",
          mac: node.querySelector("mac__address")?.textContent?.trim() || "—",
          connType: node.querySelector("conn_type")?.textContent?.trim() || "Wi-Fi",
          blocked: node.querySelector("blocked")?.textContent?.trim() || "0",
          connTime: node.querySelector("conn_time")?.textContent?.trim() || "—"
        });
      });
    }
    el.innerHTML = `<div class="card">
      <div class="card-title"><span>دستگاه‌های متصل (${items.length})</span></div>
      ${items.length === 0 ? '<div style="color:var(--muted);text-align:center;padding:12px">هیچ دستگاهی متصل نیست.</div>' :
        items.map((d) => `
          <div class="list-item">
            <div class="list-item-main">
              <div class="list-item-title">${escapeHtml(d.name)} — <span class="ltr">${escapeHtml(d.ip)}</span></div>
              <div class="list-item-sub ltr">MAC: ${escapeHtml(d.mac)} | ${escapeHtml(d.connType)} | ${escapeHtml(d.connTime)}</div>
            </div>
          </div>
        `).join("")}
    </div>`;
  }

  async function renderInternet(el) {
    let net = state.demoData.internet;
    let apn = state.demoData.apn;
    if (!state.demo) {
      try {
        const { xml } = await callJsonpXml(state.xmlNames.internet);
        net = {
          isRoaming: xmlText(xml, "isRoaming") === "true",
          isDataOpen: xmlText(xml, "isDataOpen") === "true",
          netType: xmlText(xml, "netType") || "0"
        };
      } catch (_) {}
      try {
        const { xml } = await callJsonpXml(state.xmlNames.apn);
        apn = {
          name: xmlText(xml, "mApnname"),
          apn: xmlText(xml, "mApnapn"),
          user: xmlText(xml, "mApnuser"),
          pass: xmlText(xml, "mApnpassword"),
          mcc: xmlText(xml, "mApnmcc"),
          mnc: xmlText(xml, "mApnmnc"),
          authType: xmlText(xml, "mApnauthtype") || "0",
          protocol: xmlText(xml, "mApnprotocol") || "IPv4"
        };
      } catch (_) {}
    }

    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>اتصال اینترنت موبایل</span></div>
        <label class="switch-row">
          <span>روشن بودن دیتای موبایل</span>
          <input id="net-data-open" type="checkbox" class="toggle" ${net.isDataOpen ? "checked" : ""} />
        </label>
        <label class="switch-row">
          <span>رومینگ داده (Data Roaming)</span>
          <input id="net-roaming" type="checkbox" class="toggle" ${net.isRoaming ? "checked" : ""} />
        </label>
        <div class="form-group mt-8">
          <label for="net-mode">حالت شبکه</label>
          <select id="net-mode">
            <option value="0" ${net.netType === "0" ? "selected" : ""}>خودکار (Auto 4G/3G/2G)</option>
            <option value="1" ${net.netType === "1" ? "selected" : ""}>فقط 4G (LTE)</option>
            <option value="2" ${net.netType === "2" ? "selected" : ""}>فقط 3G</option>
            <option value="3" ${net.netType === "3" ? "selected" : ""}>فقط 2G</option>
          </select>
        </div>
        <button id="btn-net-save" class="btn btn-primary btn-block">اعمال تنظیمات اینترنت</button>
      </div>

      <div class="card">
        <div class="card-title"><span>تنظیمات APN</span></div>
        <div class="form-group"><label for="apn-name">نام پروفایل</label><input id="apn-name" type="text" dir="ltr" value="${escapeHtml(apn.name)}" /></div>
        <div class="form-group"><label for="apn-val">APN</label><input id="apn-val" type="text" dir="ltr" value="${escapeHtml(apn.apn)}" /></div>
        <div class="grid-2">
          <div class="form-group"><label for="apn-user">نام کاربری</label><input id="apn-user" type="text" dir="ltr" value="${escapeHtml(apn.user)}" /></div>
          <div class="form-group"><label for="apn-pass">رمز عبور</label><input id="apn-pass" type="password" dir="ltr" value="${escapeHtml(apn.pass)}" /></div>
        </div>
        <button id="btn-apn-save" class="btn btn-primary btn-block">ذخیره APN</button>
      </div>
    `;

    $("btn-net-save").onclick = async () => {
      const type = $("net-mode").value;
      const roaming = $("net-roaming").checked ? 1 : 0;
      const isdataopen = $("net-data-open").checked ? 1 : 0;
      if (state.demo) {
        state.demoData.internet = { isRoaming: !!roaming, isDataOpen: !!isdataopen, netType: type };
        return toast("تنظیمات اینترنت (آزمایشی) اعمال شد.");
      }
      await nativeRequestRaw(`postnetwork?postnetwork={type:${type},roaming:${roaming},isdataopen:${isdataopen}}`, 9000);
      toast("درخواست اعمال تنظیمات شبکه ارسال شد.");
    };

    $("btn-apn-save").onclick = async () => {
      const payload = {
        mApnname: $("apn-name").value.trim(),
        mApnapn: $("apn-val").value.trim(),
        mApnuser: $("apn-user").value.trim(),
        mApnpassword: $("apn-pass").value,
        mApnproxy: "", mApnport: "", mApnserver: "", mApnmmsc: "", mApnmmsproxy: "", mApnmmsport: "",
        mApnmcc: apn.mcc || "", Apnmnc: apn.mnc || "", mApnauthtype: apn.authType || "0",
        mApntype: "", mApnrp: apn.protocol || "IPv4", apnroamtype: "IPv4", Apnmvnotype: ""
      };
      if (state.demo) {
        state.demoData.apn = { ...apn, name: payload.mApnname, apn: payload.mApnapn, user: payload.mApnuser, pass: payload.mApnpassword };
        return toast("APN (آزمایشی) ذخیره شد.");
      }
      const res = await nativeRequest("GET", "postApnList", { apnList: JSON.stringify(payload) }, 9000);
      const obj = parseJsonSafe(res.body) || {};
      toast(obj.state == 1 ? "تنظیمات APN ذخیره شد." : "خطا در ذخیره APN.");
    };
  }

  async function renderTraffic(el) {
    let t = state.demoData.traffic;
    let du = state.demoData.datausage;
    if (!state.demo) {
      try {
        const { xml } = await callJsonpXml(state.xmlNames.traffic);
        t = {
          down: xmlText(xml, "m__ip") || "—",
          up: xmlText(xml, "mac__address") || "—",
          total: xmlText(xml, "sumstatis") || "—",
          speed: xmlText(xml, "speed") || "—"
        };
      } catch (_) {}
      try {
        const { xml } = await callJsonpXml(state.xmlNames.datausage);
        du = {
          dataLimit: Number(xmlText(xml, "dataLimit")) === 1,
          totalUsed: xmlText(xml, "totalUsed") || "—",
          allowanceData: xmlText(xml, "allowanceData") || "—"
        };
      } catch (_) {}
    }

    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>آمار ترافیک مصرفی</span></div>
        <div class="grid-2">
          <div class="stat-box"><div class="stat-label">دانلود</div><div class="stat-value ltr">${escapeHtml(t.down)}</div></div>
          <div class="stat-box"><div class="stat-label">آپلود</div><div class="stat-value ltr">${escapeHtml(t.up)}</div></div>
          <div class="stat-box"><div class="stat-label">مجموع مصرف</div><div class="stat-value ltr">${escapeHtml(t.total)}</div></div>
          <div class="stat-box"><div class="stat-label">سرعت لحظه‌ای</div><div class="stat-value ltr">${escapeHtml(t.speed)}</div></div>
        </div>
        <button id="btn-clear-traffic" class="btn btn-ghost btn-block mt-12">صفر کردن آمار ترافیک</button>
      </div>
      <div class="card">
        <div class="card-title"><span>محدودیت حجم مصرفی</span></div>
        <div class="kv-row"><span class="kv-key">مصرف‌شده</span><span class="kv-val ltr">${escapeHtml(du.totalUsed)}</span></div>
        <div class="kv-row"><span class="kv-key">سقف مجاز فعلی</span><span class="kv-val ltr">${escapeHtml(du.allowanceData)}</span></div>
        <label class="switch-row mt-8">
          <span>فعال‌سازی محدودیت حجم</span>
          <input id="du-limit" type="checkbox" class="toggle" ${du.dataLimit ? "checked" : ""} />
        </label>
        <div class="grid-2">
          <div class="form-group"><label for="du-val">مقدار سقف</label><input id="du-val" type="number" min="0" value="10" /></div>
          <div class="form-group"><label for="du-unit">واحد</label>
            <select id="du-unit"><option value="1">MB</option><option value="2" selected>GB</option></select>
          </div>
        </div>
        <button id="btn-du-save" class="btn btn-primary btn-block">ذخیره محدودیت حجم</button>
      </div>
    `;

    $("btn-clear-traffic").onclick = () => {
      confirmModal("صفر کردن ترافیک", "آیا آمار مصرف ترافیک صفر شود؟", async () => {
        if (state.demo) {
          state.demoData.traffic = { down: "0 MB", up: "0 MB", total: "0 MB", speed: "0 Kbps" };
          toast("آمار ترافیک صفر شد.");
          return renderTraffic(el);
        }
        await nativeRequest("GET", "triffic_clear", {}, 7000);
        toast("آمار ترافیک صفر شد.");
        renderTraffic(el);
      });
    };

    $("btn-du-save").onclick = async () => {
      const enabled = $("du-limit").checked ? 1 : 0;
      const val = Number($("du-val").value || 0);
      const unit = $("du-unit").value;
      const bytes = unit === "1" ? val * 1024 * 1024 : val * 1024 * 1024 * 1024;
      if (state.demo) return toast("محدودیت حجم (آزمایشی) ذخیره شد.");
      const res = await nativeRequest("GET", "datausage", { datausageparam: JSON.stringify({ dataLimit: enabled, settingData: Math.round(bytes) }) }, 8000);
      const obj = parseJsonSafe(res.body) || {};
      toast(obj.state == 1 ? "محدودیت حجم ذخیره شد." : "خطا در ذخیره محدودیت حجم.");
    };
  }

  function renderNetwork(el) {
    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>انتخاب اپراتور / کد اپراتور</span></div>
        <p style="font-size:12px;color:var(--muted);margin-top:0">در این نسخه فرم‌ور، تغییر اپراتور از طریق کد عددی (۴ تا ۸ رقم) در endpoint <span class="ltr">/operator</span> انجام می‌شود.</p>
        <div class="form-group">
          <label for="op-pin">کد اپراتور (۴ تا ۸ رقم)</label>
          <input id="op-pin" type="text" dir="ltr" placeholder="مثال: 43211" />
        </div>
        <button id="btn-op-send" class="btn btn-primary btn-block">اعمال کد اپراتور</button>
      </div>
      <div class="card">
        <div class="card-title"><span>تغییر حالت 2G / 3G / 4G</span></div>
        <button class="btn btn-ghost btn-block" id="btn-go-internet">رفتن به بخش اینترنت و حالت شبکه</button>
      </div>
    `;
    $("btn-go-internet").onclick = () => openSubPage("internet");
    $("btn-op-send").onclick = async () => {
      const pinnumber = $("op-pin").value.trim();
      if (!/^\d{4,8}$/.test(pinnumber)) return toast("کد باید عددی و بین ۴ تا ۸ رقم باشد.");
      if (state.demo) return toast("کد اپراتور (آزمایشی) ارسال شد.");
      const res = await nativeRequest("GET", "operator", { operatorparam: JSON.stringify({ pinnumber }) }, 9000);
      const obj = parseJsonSafe(res.body) || {};
      toast(obj.state == 1 ? "با موفقیت اعمال شد." : "عملیات ناموفق بود.");
    };
  }

  async function renderPin(el) {
    let simStateText = "نامشخص";
    if (state.demo) {
      simStateText = "سیم‌کارت آماده و باز است (Demo)";
    } else {
      const res = await nativeRequest("GET", "pin_issim", {}, 6000);
      const obj = parseJsonSafe(res.body) || {};
      simStateText = obj.state == 1 ? "سیم‌کارت فعال و بدون قفل است" : "وضعیت PIN بررسی شد (کد: " + (obj.state ?? "—") + ")";
    }

    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>وضعیت سیم‌کارت</span></div>
        <div class="kv-row"><span class="kv-key">نتیجه بررسی</span><span class="kv-val">${escapeHtml(simStateText)}</span></div>
      </div>
      <div class="card">
        <div class="card-title"><span>ارسال کد PIN</span></div>
        <div class="form-group">
          <label for="pin-code">کد PIN سیم‌کارت</label>
          <input id="pin-code" type="password" dir="ltr" placeholder="مثلاً 1234" maxlength="8" />
        </div>
        <button id="btn-pin-send" class="btn btn-primary btn-block">ارسال / باز کردن قفل PIN</button>
        <div id="pin-result" class="ussd-box mt-12">پاسخ وضعیت اینجا نمایش داده می‌شود.</div>
      </div>
    `;
    $("btn-pin-send").onclick = async () => {
      const code = $("pin-code").value.trim();
      if (!code) return toast("کد PIN را وارد کنید.");
      if (state.demo) {
        $("pin-result").textContent = "پاسخ آزمایشی: کد PIN پذیرفته شد.";
        return;
      }
      const enc = code.replace(/#/g, "%23");
      const res = await nativeRequestRaw(`pin_lock?pinparam={"pinnumber":"${enc}"}`, 9000);
      const obj = parseJsonSafe(res.body) || {};
      $("pin-result").textContent = obj.state == 1 ? "درخواست ارسال شد. در حال بررسی..." : "پاسخ مودم: " + (res.body || "خطا");
      pollEndpoint("pinback", (p) => {
        if (p.state && String(p.state).trim() !== "") {
          $("pin-result").textContent = String(p.state);
          return true;
        }
        return false;
      }, 6, 2000);
    };
  }

  async function renderPhonebook(el) {
    let list = [];
    if (state.demo) {
      list = state.demoData.contacts;
    } else {
      const res = await nativeRequest("GET", "ContactList", { pageIndex: state.pbPage }, 8000);
      const obj = parseJsonSafe(res.body) || {};
      list = Array.isArray(obj.data) ? obj.data : [];
    }

    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>افزودن مخاطب جدید</span></div>
        <div class="form-group"><label for="pb-name">نام مخاطب</label><input id="pb-name" type="text" placeholder="نام..." /></div>
        <div class="form-group"><label for="pb-num">شماره تماس</label><input id="pb-num" type="text" dir="ltr" placeholder="09xxxxxxxxx" /></div>
        <button id="btn-pb-add" class="btn btn-primary btn-block">ذخیره مخاطب</button>
      </div>
      <div class="card">
        <div class="card-title"><span>مخاطبین (${list.length})</span></div>
        ${list.length === 0 ? '<div style="color:var(--muted);text-align:center;padding:12px">مخاطبی ثبت نشده است.</div>' :
          list.map((c) => `
            <div class="list-item">
              <div class="list-item-main">
                <div class="list-item-title">${escapeHtml(c.name || c.contactName || c.smsContent || "مخاطب")}</div>
                <div class="list-item-sub ltr">${escapeHtml(c.phoneNumber || "—")}</div>
              </div>
              <button class="btn btn-danger btn-sm" data-del-pb="${escapeHtml(c.contactid)}">حذف</button>
            </div>
          `).join("")}
      </div>
    `;

    $("btn-pb-add").onclick = async () => {
      const sd = $("pb-name").value.trim();
      const v = $("pb-num").value.trim();
      if (!sd || !v) return toast("نام و شماره را وارد کنید.");
      if (state.demo) {
        state.demoData.contacts.push({ contactid: Date.now(), classid: state.demoData.contacts.length, name: sd, phoneNumber: v });
        toast("مخاطب (آزمایشی) اضافه شد.");
        return renderPhonebook(el);
      }
      const res = await nativeRequest("GET", "AddContactList", { MessageList: JSON.stringify({ pnumber: v, content: sd }) }, 8000);
      const obj = parseJsonSafe(res.body) || {};
      toast(obj.state ? "مخاطب اضافه شد." : "خطا یا حافظه پر است.");
      renderPhonebook(el);
    };

    el.querySelectorAll("[data-del-pb]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-del-pb");
        confirmModal("حذف مخاطب", "آیا این مخاطب حذف شود؟", async () => {
          if (state.demo) {
            state.demoData.contacts = state.demoData.contacts.filter((c) => String(c.contactid) !== String(id));
            toast("مخاطب حذف شد.");
            return renderPhonebook(el);
          }
          await nativeRequest("GET", "DeleteContactList", { deleList: JSON.stringify([{ id: Number(id), curpage: state.pbPage }]) }, 8000);
          toast("مخاطب حذف شد.");
          renderPhonebook(el);
        });
      };
    });
  }

  async function renderRouter(el) {
    let dhcp = state.demoData.dhcp;
    if (!state.demo) {
      try {
        const { xml } = await callJsonpXml(state.xmlNames.dhcp);
        dhcp = {
          ip: xmlText(xml, "m__ip") || state.modemIp,
          start: xmlText(xml, "ipstart") || "192.168.0.100",
          end: xmlText(xml, "ipend") || "192.168.0.199"
        };
      } catch (_) {}
    }

    el.innerHTML = `
      <div class="card">
        <div class="card-title"><span>تنظیمات DHCP / LAN</span></div>
        <div class="form-group"><label for="dhcp-ip">آی‌پی روتر</label><input id="dhcp-ip" type="text" dir="ltr" value="${escapeHtml(dhcp.ip)}" /></div>
        <div class="grid-2">
          <div class="form-group"><label for="dhcp-start">شروع رنج IP</label><input id="dhcp-start" type="text" dir="ltr" value="${escapeHtml(dhcp.start)}" /></div>
          <div class="form-group"><label for="dhcp-end">پایان رنج IP</label><input id="dhcp-end" type="text" dir="ltr" value="${escapeHtml(dhcp.end)}" /></div>
        </div>
        <button id="btn-dhcp-save" class="btn btn-primary btn-block">ذخیره DHCP</button>
      </div>

      <div class="card">
        <div class="card-title"><span>تغییر رمز عبور ادمین</span></div>
        <div class="form-group"><label for="pwd-old">رمز فعلی</label><input id="pwd-old" type="password" dir="ltr" /></div>
        <div class="form-group"><label for="pwd-new">رمز جدید (۴ تا ۲۰ کاراکتر)</label><input id="pwd-new" type="password" dir="ltr" /></div>
        <div class="form-group"><label for="pwd-new2">تکرار رمز جدید</label><input id="pwd-new2" type="password" dir="ltr" /></div>
        <button id="btn-pwd-save" class="btn btn-primary btn-block">تغییر رمز ادمین</button>
      </div>

      <div class="card">
        <div class="card-title"><span>کنترل سیستم مودم</span></div>
        <div class="grid-2">
          <button id="btn-reboot" class="btn btn-ghost">ریستارت مودم</button>
          <button id="btn-poweroff" class="btn btn-danger">خاموش کردن</button>
        </div>
        <button id="btn-factory" class="btn btn-danger btn-block mt-8">بازنشانی به تنظیمات کارخانه</button>
      </div>
    `;

    $("btn-dhcp-save").onclick = async () => {
      const ipaddress = $("dhcp-ip").value.trim();
      const ipstart = $("dhcp-start").value.trim();
      const ipend = $("dhcp-end").value.trim();
      if (state.demo) {
        state.demoData.dhcp = { ip: ipaddress, start: ipstart, end: ipend };
        return toast("تنظیمات DHCP (آزمایشی) ذخیره شد.");
      }
      const res = await nativeRequest("GET", "dhcpdata", { dhcp: JSON.stringify({ ipaddress, ipstart, ipend }) }, 9000);
      const obj = parseJsonSafe(res.body) || {};
      toast(obj.state == 1 ? "ذخیره شد. مودم ممکن است نیاز به ریستارت داشته باشد." : "خطا در ذخیره DHCP.");
    };

    $("btn-pwd-save").onclick = async () => {
      const olapsd = $("pwd-old").value.trim();
      const newpsd = $("pwd-new").value.trim();
      const newpsd2 = $("pwd-new2").value.trim();
      if (olapsd.length < 4 || newpsd.length < 4 || newpsd.length > 20) return toast("طول رمز باید بین ۴ تا ۲۰ کاراکتر باشد.");
      if (newpsd !== newpsd2) return toast("رمز جدید و تکرار آن یکسان نیست.");
      if (state.demo) return toast("رمز ادمین (آزمایشی) تغییر کرد.");
      const res = await nativeRequest("GET", "modifyUser", { modifyparam: JSON.stringify({ olapsd, newpsd }) }, 9000);
      const obj = parseJsonSafe(res.body) || {};
      toast(obj.state == 1 ? "رمز ادمین با موفقیت تغییر کرد." : "رمز فعلی اشتباه است.");
    };

    $("btn-reboot").onclick = () => {
      confirmModal("ریستارت مودم", "مودم مجدداً راه‌اندازی خواهد شد. ادامه می‌دهید؟", async () => {
        if (state.demo) return toast("دستور ریستارت (آزمایشی) ارسال شد.");
        await callJsonpXml(state.xmlNames.reboot);
        toast("دستور ریستارت به مودم ارسال شد.");
      });
    };

    $("btn-poweroff").onclick = () => {
      confirmModal("خاموش کردن مودم", "مودم خاموش خواهد شد و ارتباط قطع می‌شود. ادامه می‌دهید؟", async () => {
        if (state.demo) return toast("دستور خاموش کردن (آزمایشی) ارسال شد.");
        await callJsonpXml(state.xmlNames.poweroff);
        toast("دستور خاموش کردن ارسال شد.");
      });
    };

    $("btn-factory").onclick = () => {
      confirmModal("بازنشانی کارخانه", "تمام تنظیمات مودم پاک و به حالت اولیه برمی‌گردد!", async () => {
        if (state.demo) return toast("دستور بازنشانی (آزمایشی) ارسال شد.");
        await callJsonpXml("recovery_system");
        toast("دستور بازنشانی به تنظیمات کارخانه ارسال شد.");
      });
    };
  }

  // Bootstrap
  function init() {
    if (hasNative) {
      try {
        const cfg = JSON.parse(window.AndroidBridge.getConfig());
        state.modemIp = cfg.modemIp || "192.168.0.1";
        $("login-ip").value = state.modemIp;
        $("login-user").value = cfg.savedUsername || "admin";
        $("login-pass").value = cfg.savedPassword || "";
        $("login-save-pass").checked = !!cfg.savePassword;
        applyTheme(cfg.theme || "dark");
      } catch (_) {}
    }

    $("toggle-login-pass").onclick = () => {
      const inp = $("login-pass");
      inp.type = inp.type === "password" ? "text" : "password";
    };
    $("btn-login").onclick = handleLogin;
    $("btn-demo").onclick = enterDemoMode;
    $("btn-refresh").onclick = renderCurrent;
    $("btn-theme").onclick = () => applyTheme(state.theme === "dark" ? "light" : "dark");
    $("btn-back-sub").onclick = () => navigateTab("more");

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.onclick = () => navigateTab(btn.dataset.tab);
    });
  }

  init();
})();

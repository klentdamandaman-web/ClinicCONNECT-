(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var state = { role: null, user: null, selQueue: null, selAll: null, selMed: null, selDoc: null, lastSearch: null };
  var useDemo = false;

  // ------------------------------------------------------- static demo store
  var sevRank = { High: 3, Moderate: 2, Low: 1 };
  var demo = {
    session: null,
    nextId: 4,
    users: {
      staff: { role: "Staff", password: "123" },
      patient: { role: "Patient", password: "123" }
    },
    clinic: { status: "Open", hours: "Mon-Fri 8:00 AM - 5:00 PM" },
    medicines: [
      { name: "Paracetamol 500mg", stock: 24, status: "Available" },
      { name: "Ibuprofen 200mg", stock: 6, status: "Low Stock" },
      { name: "Cetirizine 10mg", stock: 0, status: "Out of Stock" }
    ],
    doctors: [
      { name: "Dr. Reyes", specialty: "General Physician", schedule: "Mon-Wed 9am-3pm", status: "Available" },
      { name: "Dr. Santos", specialty: "Internal Medicine", schedule: "Thu-Fri 10am-4pm", status: "Busy" }
    ],
    forms: [
      { id: 1, name: "Sample Patient A", age: 20, contact: "09000000001", severity: "High", status: "Waiting", submitted: "Demo Time", account: "patient", concern: "High fever and headache", source: "Online" },
      { id: 2, name: "Sample Patient B", age: 19, contact: "09000000002", severity: "Moderate", status: "Waiting", submitted: "Demo Time", account: "patient", concern: "Mild cough and sore throat", source: "Walk-in" },
      { id: 3, name: "Sample Patient C", age: 21, contact: "09000000003", severity: "Low", status: "Waiting", submitted: "Demo Time", account: "patient", concern: "Routine checkup request", source: "Online" }
    ],
    undoStack: [],
    redoStack: []
  };

  function medStatus(stock) {
    var n = Number(stock) || 0;
    if (n <= 0) return "Out of Stock";
    if (n <= 10) return "Low Stock";
    return "Available";
  }

  function sortedWaiting() {
    return demo.forms
      .filter(function (f) { return f.status === "Waiting"; })
      .sort(function (a, b) {
        var d = (sevRank[b.severity] || 0) - (sevRank[a.severity] || 0);
        return d !== 0 ? d : a.id - b.id;
      })
      .map(function (f, idx) {
        var copy = Object.assign({}, f);
        copy.position = idx + 1;
        return copy;
      });
  }

  function mockApi(method, url, data) {
    var d = data || {};
    if (url === "/api/session") {
      return { ok: true, loggedIn: !!demo.session, role: demo.session && demo.session.role, username: demo.session && demo.session.username };
    }
    if (url === "/api/login") {
      var u = (d.username || "").trim();
      var acc = demo.users[u];
      if (!acc || acc.password !== d.password || acc.role !== d.role) {
        return { ok: false, error: "Invalid demo credentials." };
      }
      demo.session = { role: acc.role, username: u };
      return { ok: true, role: acc.role, username: u };
    }
    if (url === "/api/register") {
      var nu = (d.username || "").trim();
      if (!nu || !d.password) return { ok: false, error: "Username and password are required." };
      if (demo.users[nu]) return { ok: false, error: "Username already exists." };
      demo.users[nu] = { role: "Patient", password: d.password };
      return { ok: true, username: nu };
    }
    if (url === "/api/logout") {
      demo.session = null;
      return { ok: true };
    }
    if (url === "/api/medicines") {
      return { ok: true, items: demo.medicines.slice() };
    }
    if (url === "/api/medicines/add") {
      var mn = (d.name || "").trim();
      var ms = Math.max(0, parseInt(d.stock, 10) || 0);
      if (!mn) return { ok: false, error: "Medicine name is required." };
      demo.medicines.push({ name: mn, stock: ms, status: medStatus(ms) });
      return { ok: true, message: "Medicine added (demo)." };
    }
    if (url === "/api/medicines/update") {
      var found = demo.medicines.find(function (m) { return m.name.toLowerCase() === (d.name || "").trim().toLowerCase(); });
      if (!found) return { ok: false, error: "Medicine not found." };
      found.stock = Math.max(0, parseInt(d.stock, 10) || 0);
      found.status = medStatus(found.stock);
      return { ok: true, message: "Stock updated (demo)." };
    }
    if (url === "/api/medicines/remove") {
      demo.medicines = demo.medicines.filter(function (m) { return m.name !== d.name; });
      return { ok: true, message: "Medicine removed (demo)." };
    }
    if (url === "/api/clinic") {
      return { ok: true, status: demo.clinic.status, hours: demo.clinic.hours, doctors: demo.doctors.slice() };
    }
    if (url === "/api/clinic/update") {
      if (d.status) demo.clinic.status = d.status;
      if (d.hours) demo.clinic.hours = d.hours;
      return { ok: true, message: "Clinic info updated (demo)." };
    }
    if (url === "/api/doctors/add") {
      if (!(d.name || "").trim()) return { ok: false, error: "Doctor name is required." };
      demo.doctors.push({ name: d.name.trim(), specialty: (d.specialty || "General").trim(), schedule: (d.schedule || "TBD").trim(), status: d.status || "Available" });
      return { ok: true, message: "Doctor added (demo)." };
    }
    if (url === "/api/doctors/status") {
      var doc = demo.doctors.find(function (x) { return x.name === d.name; });
      if (!doc) return { ok: false, error: "Doctor not found." };
      doc.status = d.status || doc.status;
      return { ok: true, message: "Doctor status updated (demo)." };
    }
    if (url === "/api/doctors/remove") {
      demo.doctors = demo.doctors.filter(function (x) { return x.name !== d.name; });
      return { ok: true, message: "Doctor removed (demo)." };
    }
    if (url === "/api/forms/submit") {
      var isStaff = demo.session && demo.session.role === "Staff";
      var nf = {
        id: demo.nextId++,
        name: (d.name || "").trim() || "Anonymous",
        age: parseInt(d.age, 10) || 0,
        contact: (d.contact || "").trim() || "N/A",
        severity: d.severity || "Low",
        status: "Waiting",
        submitted: new Date().toLocaleTimeString(),
        account: (demo.session && demo.session.username) || "guest",
        concern: (d.concern || "").trim() || "N/A",
        source: isStaff ? "Walk-in" : "Online"
      };
      demo.forms.push(nf);
      demo.redoStack = [];
      return { ok: true, message: "Form #" + nf.id + " submitted (demo)." };
    }
    if (url === "/api/history") {
      var accName = demo.session && demo.session.username;
      var mine = demo.forms.filter(function (f) { return f.account === accName; });
      return { ok: true, items: mine };
    }
    if (url === "/api/queue") {
      var w = sortedWaiting();
      return {
        ok: true,
        next: w[0] || null,
        waiting: w.length,
        items: w,
        heap: w.map(function (x) { return "#" + x.id + "(" + x.severity[0] + ")"; }),
        heapValid: true,
        total: demo.forms.length,
        undoCount: demo.undoStack.length,
        redoCount: demo.redoStack.length
      };
    }
    if (url === "/api/queue/next") {
      var wNext = sortedWaiting();
      if (!wNext.length) return { ok: false, error: "Queue is empty." };
      var target = demo.forms.find(function (f) { return f.id === wNext[0].id; });
      target.status = "Served";
      demo.undoStack.push(target.id);
      demo.redoStack = [];
      return { ok: true, message: "Called Form #" + target.id + " (demo)." };
    }
    if (url === "/api/queue/undo") {
      var lastId = demo.undoStack.pop();
      if (!lastId) return { ok: false, error: "Nothing to undo." };
      var fUndo = demo.forms.find(function (f) { return f.id === lastId; });
      if (fUndo) { fUndo.status = "Waiting"; demo.redoStack.push(lastId); }
      return { ok: true, message: "Undid call for Form #" + lastId + " (demo)." };
    }
    if (url === "/api/queue/redo") {
      var redoId = demo.redoStack.pop();
      if (!redoId) return { ok: false, error: "Nothing to redo." };
      var fRedo = demo.forms.find(function (f) { return f.id === redoId; });
      if (fRedo) { fRedo.status = "Served"; demo.undoStack.push(redoId); }
      return { ok: true, message: "Redid call for Form #" + redoId + " (demo)." };
    }
    if (url === "/api/forms") {
      return { ok: true, items: demo.forms.slice() };
    }
    if (url === "/api/search") {
      var q = (d.q || "").trim().toLowerCase();
      var matches = !q ? demo.forms.slice() : demo.forms.filter(function (f) {
        return JSON.stringify(f).toLowerCase().indexOf(q) !== -1;
      });
      return { ok: true, items: matches, count: matches.length, method: "demo-filter", operations: matches.length };
    }
    if (url === "/api/forms/severity") {
      var fSev = demo.forms.find(function (f) { return String(f.id) === String(d.id); });
      if (!fSev) return { ok: false, error: "Form not found." };
      fSev.severity = d.severity;
      return { ok: true, message: "Severity updated for Form #" + fSev.id + " (demo)." };
    }
    if (url === "/api/forms/delete") {
      demo.forms = demo.forms.filter(function (f) { return String(f.id) !== String(d.id); });
      return { ok: true, message: "Form #" + d.id + " deleted (demo)." };
    }
    return { ok: false, error: "Endpoint not available in static demo mode." };
  }

  // ---------------------------------------------------------------- helpers
  function esc(s) { var d = document.createElement("div"); d.textContent = s == null ? "" : String(s); return d.innerHTML; }
  function show(id, on) { $(id).classList.toggle("hidden", !on); }
  function say(text, ok) { var m = $("msg"); m.textContent = text || ""; m.className = "msg " + (ok ? "ok" : "err"); }
  function enc(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k] == null ? "" : o[k]); }).join("&"); }
  function api(method, url, data) {
    if (useDemo) {
      var mj = mockApi(method, url, data);
      return mj.ok ? Promise.resolve(mj) : Promise.reject(new Error(mj.error || "Request failed."));
    }
    var opt = { method: method, credentials: "same-origin" };
    if (method === "POST") { opt.headers = { "Content-Type": "application/x-www-form-urlencoded" }; opt.body = enc(data || {}); }
    else if (data) url += "?" + enc(data);
    return fetch(url, opt).then(function (r) {
      return r.text().then(function (txt) {
        try {
          var j = JSON.parse(txt);
          if (!j.ok) throw new Error(j.error || "Request failed.");
          return j;
        } catch (parseErr) {
          useDemo = true;
          var fallback = mockApi(method, url, data);
          if (!fallback.ok) throw new Error(fallback.error || "Request failed.");
          return fallback;
        }
      });
    });
  }
  function fail(e) { say(e.message, false); }
  function table(id, cols, rows, onPick, keyFn) {
    var t = $(id), h = "<thead><tr>" + cols.map(function (c) { return "<th>" + esc(c[0]) + "</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function (r, i) {
      h += "<tr data-i=\"" + i + "\">" + cols.map(function (c) { var v = c[1](r); return "<td>" + (c[2] ? c[2](v, r) : esc(v)) + "</td>"; }).join("") + "</tr>";
    });
    if (!rows.length) h += "<tr><td colspan=\"" + cols.length + "\">No records.</td></tr>";
    t.innerHTML = h + "</tbody>";
    if (onPick) Array.prototype.forEach.call(t.querySelectorAll("tbody tr[data-i]"), function (tr) {
      tr.addEventListener("click", function () {
        Array.prototype.forEach.call(t.querySelectorAll("tr.sel"), function (x) { x.classList.remove("sel"); });
        tr.classList.add("sel"); onPick(rows[+tr.getAttribute("data-i")]);
      });
      var r = rows[+tr.getAttribute("data-i")];
      if (keyFn && keyFn(r)) { tr.classList.add("sel"); }
    });
  }
  var sevCell = function (v) { return "<span class=\"sev-" + esc(v) + "\">" + esc(v) + "</span>"; };

  // ------------------------------------------------------------------ tabs
  function wireTabs(navId) {
    var nav = $(navId);
    Array.prototype.forEach.call(nav.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(nav.querySelectorAll("button"), function (x) {
          x.classList.remove("on"); show(x.getAttribute("data-tab"), false);
        });
        b.classList.add("on"); show(b.getAttribute("data-tab"), true); say("", true); refresh();
      });
    });
  }

  // ------------------------------------------------------------ form builder
  function buildForm(boxId, walkIn) {
    var p = boxId.charAt(0) + "_";
    $(boxId).innerHTML =
      "<div class=\"formgrid\">" +
      "<label>Patient name <input id=\"" + p + "name\" maxlength=\"60\"></label>" +
      "<label>Age <input id=\"" + p + "age\" maxlength=\"3\"></label>" +
      "<label>Contact number <input id=\"" + p + "contact\" maxlength=\"20\"></label>" +
      "<label>Illness severity <select id=\"" + p + "sev\"><option>Low</option><option>Moderate</option><option>High</option></select></label>" +
      "<label>Concern / symptoms <textarea id=\"" + p + "concern\" rows=\"4\" maxlength=\"500\"></textarea></label>" +
      "<div class=\"row\"><button id=\"" + p + "go\">" + (walkIn ? "Submit Walk-in Form" : "Submit Form") + "</button></div>" +
      "<p class=\"note\">Prototype notice: use synthetic (made-up) data only. Severity only orders the waiting line; it is not a diagnosis.</p></div>";
    $(p + "go").addEventListener("click", function () {
      api("POST", "/api/forms/submit", { name: $(p + "name").value, age: $(p + "age").value, contact: $(p + "contact").value, severity: $(p + "sev").value, concern: $(p + "concern").value })
        .then(function (j) {
          say(j.message, true);
          ["name", "age", "contact", "concern"].forEach(function (f) { $(p + f).value = ""; });
          refresh();
        }).catch(fail);
    });
  }

  // ------------------------------------------------------------ data refresh
  function activeTab(navId) { var b = $(navId).querySelector("button.on"); return b ? b.getAttribute("data-tab") : null; }

  function refresh() {
    if (state.role === "Patient") {
      var t = activeTab("ptabs");
      if (t === "p_med") api("GET", "/api/medicines").then(function (j) {
        table("p_medT", [["Medicine", function (r) { return r.name; }], ["Stock", function (r) { return r.stock; }], ["Status", function (r) { return r.status; }]], j.items); }).catch(fail);
      if (t === "p_doc") api("GET", "/api/clinic").then(function (j) {
        $("p_clinic").textContent = "Clinic: " + j.status + "   |   Hours: " + j.hours;
        table("p_docT", [["Doctor", function (r) { return r.name; }], ["Specialty", function (r) { return r.specialty; }], ["Schedule", function (r) { return r.schedule; }], ["Status", function (r) { return r.status; }]], j.doctors); }).catch(fail);
      if (t === "p_hist") api("GET", "/api/history").then(function (j) {
        var box = $("p_histBox");
        if (!j.items.length) { box.innerHTML = "<p>No submitted forms yet.</p>"; return; }
        box.innerHTML = j.items.map(function (f) {
          return "<div class=\"hcard\"><b>Form #" + f.id + "</b> &nbsp; <span class=\"sev-" + esc(f.severity) + "\">" + esc(f.severity) + "</span> &nbsp; Status: <b>" + esc(f.status) + "</b>" +
            (f.status === "Waiting" ? " &nbsp; Queue position: <b>" + f.position + "</b>" : "") +
            "<div class=\"d\">Submitted: " + esc(f.submitted) + "</div><div>" + esc(f.name) + ", age " + f.age + ", contact " + esc(f.contact) + "</div><div>" + esc(f.concern) + "</div></div>";
        }).join("");
      }).catch(fail);
    } else if (state.role === "Staff") {
      var s = activeTab("stabs");
      if (s === "s_queue") loadQueue();
      if (s === "s_all") { if (state.lastSearch) runSearch(); else loadAll(); }
      if (s === "s_med") loadMed();
      if (s === "s_doc") loadDoc();
    }
  }

  var formCols = function (withPos, withSource) {
    var c = [];
    if (withPos) c.push(["Position", function (r) { return r.position; }]);
    c.push(["Form ID", function (r) { return r.id; }], ["Severity", function (r) { return r.severity; }, sevCell], ["Status", function (r) { return r.status; }],
      ["Submitted", function (r) { return r.submitted; }], ["Patient", function (r) { return r.name; }], ["Age", function (r) { return r.age; }],
      ["Concern", function (r) { return r.concern; }]);
    if (withSource !== false) c.push(["Source", function (r) { return r.source; }]);
    return c;
  };
  function detail(boxId, f) {
    var b = $(boxId); b.classList.remove("hidden");
    b.innerHTML = "<b>Form #" + f.id + "</b> (" + esc(f.severity) + ", " + esc(f.status) + ")<br>Patient: " + esc(f.name) + ", age " + f.age + "<br>Contact: " + esc(f.contact) +
      "<br>Account: " + esc(f.account) + " &nbsp; Submitted: " + esc(f.submitted) + "<br>Concern: " + esc(f.concern);
  }

  function loadQueue() {
    api("GET", "/api/queue").then(function (j) {
      $("nextBox").textContent = j.next ? "Next patient: Form #" + j.next.id + " | " + j.next.severity + " | " + j.next.name + "   (" + j.waiting + " waiting)" : "The waiting queue is empty.";
      var walk = j.items.filter(function (r) { return r.source === "Walk-in"; });
      var online = j.items.filter(function (r) { return r.source !== "Walk-in"; });
      $("q_walk_n").textContent = "(" + walk.length + " waiting)"; $("q_online_n").textContent = "(" + online.length + " waiting)";
      var pick = function (other) { return function (r) { state.selQueue = r; detail("q_detail", r); Array.prototype.forEach.call($(other).querySelectorAll("tr.sel"), function (x) { x.classList.remove("sel"); }); }; };
      var isSel = function (r) { return state.selQueue && state.selQueue.id === r.id; };
      table("q_walk", formCols(true, false), walk, pick("q_online"), isSel);
      table("q_online", formCols(true, false), online, pick("q_walk"), isSel);
      var stillThere = state.selQueue && j.items.some(function (r) { return r.id === state.selQueue.id; });
      if (!stillThere) { state.selQueue = null; show("q_detail", false); }
      $("heapNote").textContent = "Heap array (level order): " + (j.heap.length ? j.heap.join("  ") : "empty") + "   |   Heap property valid: " + (j.heapValid ? "yes" : "NO") + "   |   Forms stored: " + j.total + "   |   Undo stack: " + j.undoCount + "   |   Redo stack: " + j.redoCount;
    }).catch(fail);
  }
  function loadAll() {
    api("GET", "/api/forms").then(function (j) { showAll(j.items); $("a_result").textContent = j.items.length + " forms"; }).catch(fail);
  }
  function showAll(items) {
    table("a_table", formCols(false), items, function (r) { state.selAll = r; });
  }
  function runSearch() {
    var q = $("a_q").value;
    api("GET", "/api/search", { q: q, field: $("a_field").value }).then(function (j) {
      state.lastSearch = q; showAll(j.items);
      $("a_result").textContent = j.count + " match(es) | method: " + j.method + " | hash operations: " + j.operations;
    }).catch(function (e) { state.lastSearch = null; fail(e); });
  }
  function loadMed() {
    api("GET", "/api/medicines").then(function (j) {
      table("m_table", [["Medicine", function (r) { return r.name; }], ["Stock", function (r) { return r.stock; }], ["Status", function (r) { return r.status; }]], j.items,
        function (r) { state.selMed = r; $("m_name").value = r.name; $("m_stock").value = r.stock; });
    }).catch(fail);
  }
  function loadDoc() {
    api("GET", "/api/clinic").then(function (j) {
      if (document.activeElement !== $("c_hours")) { $("c_status").value = j.status; $("c_hours").value = j.hours; }
      table("d_table", [["Doctor", function (r) { return r.name; }], ["Specialty", function (r) { return r.specialty; }], ["Schedule", function (r) { return r.schedule; }], ["Status", function (r) { return r.status; }]], j.doctors,
        function (r) { state.selDoc = r; });
    }).catch(fail);
  }

  function act(url, data, after) { return api("POST", url, data).then(function (j) { say(j.message, true); if (after) after(); refresh(); }).catch(fail); }

  // ------------------------------------------------------------------ events
  function enter(role, user) {
    state.role = role; state.user = user;
    show("login", false); show("who", true); show("patient", role === "Patient"); show("staff", role === "Staff");
    $("whoText").textContent = role + ": " + user; $("where").textContent = "| " + role + " Panel";
    if (role === "Patient") buildForm("p_formBox", false); else buildForm("w_formBox", true);
    say("", true); refresh();
  }
  function leave() {
    state = { role: null, user: null, selQueue: null, selAll: null, selMed: null, selDoc: null, lastSearch: null };
    show("patient", false); show("staff", false); show("who", false); show("login", true); $("where").textContent = ""; $("l_pass").value = "";
  }

  $("l_go").addEventListener("click", function () {
    api("POST", "/api/login", { role: $("l_role").value, username: $("l_user").value, password: $("l_pass").value })
      .then(function (j) { enter(j.role, j.username); }).catch(fail);
  });
  $("l_pass").addEventListener("keydown", function (e) { if (e.key === "Enter") $("l_go").click(); });
  $("l_reg").addEventListener("click", function () { show("regBox", true); });
  $("r_cancel").addEventListener("click", function () { show("regBox", false); });
  $("r_go").addEventListener("click", function () {
    api("POST", "/api/register", { username: $("r_user").value, password: $("r_pass").value })
      .then(function (j) { say("Account \"" + j.username + "\" was created. You can log in now.", true); show("regBox", false); $("l_user").value = j.username; $("l_role").value = "Patient"; }).catch(fail);
  });
  $("logout").addEventListener("click", function () { api("POST", "/api/logout", {}).then(leave).catch(fail); });
  wireTabs("ptabs"); wireTabs("stabs");

  $("q_call").addEventListener("click", function () { act("/api/queue/next", {}); });
  $("q_undo").addEventListener("click", function () { act("/api/queue/undo", {}); });
  $("q_redo").addEventListener("click", function () { act("/api/queue/redo", {}); });
  $("q_apply").addEventListener("click", function () {
    if (!state.selQueue) return say("Please select a form first.", false);
    act("/api/forms/severity", { id: state.selQueue.id, severity: $("q_sev").value });
  });
  $("q_del").addEventListener("click", function () {
    if (!state.selQueue) return say("Please select a form first.", false);
    if (confirm("Delete Form #" + state.selQueue.id + "? This cannot be undone.")) act("/api/forms/delete", { id: state.selQueue.id });
  });
  $("a_go").addEventListener("click", runSearch);
  $("a_q").addEventListener("keydown", function (e) { if (e.key === "Enter") runSearch(); });
  $("a_clear").addEventListener("click", function () { state.lastSearch = null; $("a_q").value = ""; loadAll(); });
  $("a_del").addEventListener("click", function () {
    if (!state.selAll) return say("Please select a form first.", false);
    if (confirm("Delete Form #" + state.selAll.id + "? This cannot be undone.")) act("/api/forms/delete", { id: state.selAll.id }, function () { state.selAll = null; });
  });
  $("m_add").addEventListener("click", function () { act("/api/medicines/add", { name: $("m_name").value, stock: $("m_stock").value }); });
  $("m_upd").addEventListener("click", function () { act("/api/medicines/update", { name: $("m_name").value, stock: $("m_stock").value }); });
  $("m_rem").addEventListener("click", function () {
    if (!state.selMed) return say("Please select a medicine first.", false);
    act("/api/medicines/remove", { name: state.selMed.name }, function () { state.selMed = null; $("m_name").value = ""; $("m_stock").value = ""; });
  });
  $("c_set").addEventListener("click", function () { act("/api/clinic/update", { status: $("c_status").value, hours: $("c_hours").value }); });
  $("d_add").addEventListener("click", function () { act("/api/doctors/add", { name: $("d_name").value, specialty: $("d_spec").value, schedule: $("d_sched").value, status: $("d_status").value }); });
  $("d_set").addEventListener("click", function () {
    if (!state.selDoc) return say("Please select a doctor first.", false);
    act("/api/doctors/status", { name: state.selDoc.name, status: $("d_status").value });
  });
  $("d_rem").addEventListener("click", function () {
    if (!state.selDoc) return say("Please select a doctor first.", false);
    act("/api/doctors/remove", { name: state.selDoc.name }, function () { state.selDoc = null; });
  });

  api("GET", "/api/session").then(function (j) { if (j.loggedIn) enter(j.role, j.username); }).catch(function () {});
})();

import { shapes, choices } from "./icons.js";
import {
  initializeApp,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  getDatabase,
  ref,
  onValue,
  runTransaction,
  indexedDBLocalPersistence,
  setPersistence,
} from "./firebase.js?v=3";
const app = initializeApp({
  apiKey: "AIzaSyAOMP-emSNwjoLKKv0etMwkKzeHBRixdM4",
  authDomain: "arquiver-979b2.firebaseapp.com",
  projectId: "arquiver-979b2",
  appId: "1:409190420412:web:8742239b54f11edb4165b9",
  databaseURL: "https://arquiver-979b2-default-rtdb.firebaseio.com",
});
const auth = getAuth(app),
  db = getDatabase(app),
  $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog"),
  out = $("output");
const paths = {
  home: "M3 10 12 3l9 7v10H15v-6H9v6H3Z",
  folder:
    "M2 6Q2 4 4 4H9L12 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18Z M3 10H21",
  plus: "M5 12H19M12 5V19",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  settings:
    "M3 7H8M14 7H21M3 17H12M18 17H21M14 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  copy: "M9 9H20V21H9Z M15 5V3H4V15H5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15L21 21",
  lock: "M5 10H19V21H5Z M8 10V7a4 4 0 0 1 8 0V10M12 15V16",
  check: "M4 12L10 18L20 6",
  x: "M6 6L18 18M6 18L18 6",
  mail: "M2 5H22V19H2ZM3 6L12 13L21 6",
  edit: "M4 16L17 3L21 7L8 20L3 21Z",
  eye: "M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};
const icon = (k) =>
    shapes[k] && ["bell", "eye-off"].includes(k)
      ? shapes[k]
      : '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
        paths[k] +
        '"/></svg>',
  esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const btn = (act, label, ico = "", cls = "") =>
  `<button type="button" data-do="${act}" class="${cls}" aria-label="${esc(label)}">${ico ? icon(ico) : ""}${cls === "round" ? "" : esc(label)}</button>`;
let timer,
  user,
  remote,
  key,
  vault,
  wire,
  rev = 0,
  unsub,
  online = false,
  view = "home",
  filter = "",
  query = "",
  folder = "",
  busy = false,
  install,
  session = 0,
  last = Date.now(),
  editing;
function toast(s) {
  (modal.open ? modal : document.body).append(out);
  clearTimeout(timer);
  out.hidden = false;
  out.textContent = s;
  timer = setTimeout(() => (out.hidden = true), 3400);
}
function close() {
  out.hidden = true;
  document.body.append(out);
  modal.close();
  modal.innerHTML = "";
  editing = null;
}
modal.oncancel = (e) => {
  e.preventDefault();
  if (!busy) close();
};
function form(title, html, action, submit = "Salvar") {
  document.body.append(out);
  editing = rev;
  modal.innerHTML = `<div class="row"><h2>${title}</h2>${btn("close", "Fechar", "x", "round")}</div><form>${html}<button class="primary">${submit}</button><small role="alert"></small></form>`;
  modal.showModal();
  modal.scrollTop = 0;
  $("dialog form").onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const f = e.target,
      b = f.querySelector(".primary");
    b.disabled = true;
    try {
      await action(Object.fromEntries(new FormData(f)));
    } catch (err) {
      f.querySelector("small").textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
}
const enc = new TextEncoder(),
  bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
  random = (n) => crypto.getRandomValues(new Uint8Array(n));
function b64(buf) {
  let a = new Uint8Array(buf),
    s = "";
  for (let i = 0; i < a.length; i += 8192)
    s += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(s);
}
async function derive(pass, salt) {
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: bytes(salt), iterations: 600000, hash: "SHA-256" },
    k,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
const params = (w) => ({
  name: "AES-GCM",
  iv: bytes(w.iv),
  additionalData: enc.encode(user.uid + ":" + w.rev),
});
async function decrypt(w, k) {
  return JSON.parse(
    new TextDecoder().decode(
      await crypto.subtle.decrypt(params(w), k, bytes(w.box)),
    ),
  );
}
async function commit(data, k = key, salt = wire?.salt, base = editing ?? rev) {
  if (!online) throw Error("Sem conexão. Tente de novo ao conectar.");
  if (base !== rev || base !== (wire?.rev ?? 0))
    throw Error("Houve outra edição. Feche e abra novamente.");
  const token = session,
    w = { rev: base + 1, salt, iv: b64(random(12)) };
  busy = true;
  try {
    w.box = b64(
      await crypto.subtle.encrypt(
        params(w),
        k,
        enc.encode(JSON.stringify(data)),
      ),
    );
    if (token !== session) return;
    if (w.box.length > 2000000)
      throw Error("O cofre atingiu o limite de tamanho.");
    const result = await runTransaction(
      remote,
      (old) => ((old?.rev ?? 0) === base ? w : undefined),
      { applyLocally: false },
    ).catch(() => {
      throw Error("Falha ao salvar. Verifique a conexão.");
    });
    if (token !== session) return;
    if (!result.committed)
      throw Error("Houve outra edição. Feche e abra novamente.");
    key = k;
    last = Date.now();
    close();
    if (!wire || wire.rev <= w.rev) {
      wire = w;
      vault = data;
      rev = w.rev;
      render();
    } else await receive(wire);
  } finally {
    busy = false;
  }
}
async function receive(w) {
  if (wire && (!w || w.rev < wire.rev)) return;
  wire = w;
  if (!key) {
    gate();
    return;
  }
  if (!w || w.rev <= rev) return;
  const current = key;
  try {
    const d = await decrypt(w, current);
    if (current === key && wire === w && rev < w.rev) {
      vault = d;
      rev = w.rev;
      render();
    }
  } catch {
    if (key === current) await manualLock();
  }
}
let remembered = false;
function deviceKey(uid, mode, value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("arquiver-device", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = open.onblocked = () =>
      reject(Error("Armazenamento indisponível"));
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(
          "keys",
          mode === "get" ? "readonly" : "readwrite",
        );
        const store = tx.objectStore("keys");
        const op =
          mode === "put"
            ? store.put(value, uid)
            : mode === "delete"
              ? store.delete(uid)
              : store.get(uid);
        tx.oncomplete = () => resolve(op.result);
        tx.onabort = () => reject(tx.error);
      } catch (err) {
        reject(err);
      } finally {
        db.close();
      }
    };
  });
}
const accessFlag = (uid) => "arquiver-unlock:" + uid;
async function rememberDevice(k, token) {
  const uid = user.uid;
  try {
    await deviceKey(uid, "put", k);
    if (token !== session || key !== k) return;
    localStorage.setItem(accessFlag(uid), "1");
    remembered = true;
  } catch {
    if (token === session)
      toast("Não foi possível salvar o acesso neste dispositivo.");
  }
}
async function forgetDevice(uid) {
  localStorage.removeItem(accessFlag(uid));
  try {
    await deviceKey(uid, "delete");
  } catch {
    toast("Não foi possível apagar a chave. Limpe os dados do site.");
  }
}
function manualLock() {
  const uid = user.uid;
  lock();
  return forgetDevice(uid);
}
window.addEventListener("storage", (e) => {
  if (
    user &&
    remembered &&
    (e.key === null || e.key === accessFlag(user.uid)) &&
    !e.newValue
  )
    lock();
});

function lock() {
  remembered = false;
  session++;
  key = vault = null;
  rev = 0;
  query = filter = folder = "";
  view = "home";
  close();
  gate();
}
function gate() {
  const fresh = wire === null;
  main.innerHTML = `<section class="gate"><img src="icon.svg" width="95" alt=""><h1>Arquiver</h1>${!user ? `<button class="google" data-do="google"><strong>G</strong> Entrar com Google</button>` : `<p>${esc(user.email)}</p>${wire === undefined ? "<p>Conectando…</p>" : `<form><label>Senha mestra<input type="password" autocomplete="${fresh ? "new" : "current"}-password" minlength="12" required placeholder="${fresh ? "Mínimo de 12 caracteres" : "Senha do cofre"}"></label>${fresh ? '<label>Confirmar senha<input type="password" autocomplete="new-password" required></label><p>Guarde essa senha. Sem ela, não há como recuperar o cofre.</p>' : ""}<label class="used"><input type="checkbox" name="remember">Salvar neste dispositivo</label><button class="primary">${fresh ? "Criar cofre" : "Desbloquear"}</button><small role="alert"></small></form>`}${btn("exit", "Trocar de conta")}`}</section>`;
  const f = $("main form");
  if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const remember = f.elements.remember.checked,
      pass = f[0].value,
      token = session,
      w = wire;
    const fail = (s) => {
      f.querySelector("small").textContent = s;
      f.querySelector("button").disabled = false;
    };
    if (fresh && (pass !== f[1].value || pass.trim().length < 12))
      return fail("Confira as duas senhas e o tamanho mínimo.");
    f.querySelector("button").disabled = true;
    try {
      const salt = w?.salt || b64(random(16)),
        k = await derive(pass, salt);
      if (token !== session || w !== wire) return;
      if (fresh) {
        await commit({ items: [], folders: [] }, k, salt, 0);
        if (remember && session === token && key === k)
          await rememberDevice(k, token);
        return;
      }
      const d = await decrypt(w, k);
      if (token === session && w === wire) {
        key = k;
        vault = d;
        rev = w.rev;
        last = Date.now();
        if (remember) await rememberDevice(k, token);
        if (session === token) render();
      }
    } catch (err) {
      fail(
        fresh ? err.message : "Não foi possível abrir. Confira a senha mestra.",
      );
    }
  };
}
onValue(ref(db, ".info/connected"), (s) => {
  online = s.val() === true;
  if (vault) render();
});
try {
  await setPersistence(auth, indexedDBLocalPersistence);
} catch {
  toast("O navegador pode solicitar o login novamente.");
}
onAuthStateChanged(auth, async (u) => {
  unsub?.();
  user = u;
  wire = undefined;
  lock();
  if (u) {
    const token = session;
    try {
      if (localStorage.getItem(accessFlag(u.uid)) === "1") {
        const saved = await deviceKey(u.uid, "get");
        if (token !== session) return;
        if (saved && localStorage.getItem(accessFlag(u.uid)) === "1") {
          key = saved;
          remembered = true;
          last = Date.now();
        }
      }
    } catch {
      toast("Use a senha mestra para abrir o cofre.");
    }
    if (token !== session) return;
    remote = ref(db, "vaults/" + u.uid);
    unsub = onValue(
      remote,
      (s) => {
        if (user !== u) return;
        if (s.val() === null && remembered) {
          key = null;
          remembered = false;
          void forgetDevice(u.uid);
        }
        return receive(s.val());
      },
      () => {
        wire = undefined;
        lock();
        $("main p:last-of-type").textContent =
          "Acesso indisponível. Entre de novo.";
      },
    );
  }
});
const day = 86400000,
  done = (i) => i.days > 0 && Date.now() >= i.start + i.days * day,
  state = (i) => (i.used ? "Usados" : done(i) ? "Prontos" : "Em espera");
function elapsed(i) {
  let m = Math.max(0, Math.floor((Date.now() - i.start) / 60000));
  return (
    Math.floor(m / 1440) +
    "d " +
    Math.floor((m % 1440) / 60) +
    "h " +
    (m % 60) +
    "min"
  );
}
function card(i) {
  const status = state(i),
    pct = i.days
      ? Math.max(
          0,
          Math.min(100, ((Date.now() - i.start) / day / i.days) * 100),
        )
      : 0;
  return `<article class="${status === "Prontos" ? "ready" : ""}"><div class="row"><button class="address" data-do="item:${i.id}"><b>${esc(i.email)}</b><span>${esc([i.folder, ...i.tags.map((t) => "#" + t)].filter(Boolean).join(" · ") || status)}</span></button>${btn("copy:" + i.id, "Copiar e-mail", "copy", "round")}</div>
 <button class="time row" data-do="item:${i.id}">${icon("clock")}${elapsed(i)}<em>${i.used ? "Usado" : done(i) ? "✓ Pronto" : i.days ? "Meta de " + i.days + "d" : "Sem meta"}</em></button>${i.days && !i.used ? `<div class="bar"><div style="width:${pct}%"></div></div>` : ""}</article>`;
}
function list() {
  if (!$("#list")) return;
  let items = vault.items.filter(
    (i) =>
      (view !== "clock" || (i.days && !i.used)) &&
      (!filter || state(i) === filter) &&
      (!folder || i.folder === folder) &&
      [i.email, i.folder, ...i.tags]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase().replace(/^#/, "")),
  );
  if (view === "clock")
    items.sort((a, b) => a.start + a.days * day - b.start - b.days * day);
  $("#list").innerHTML =
    items.map(card).join("") ||
    `<div class="empty">${icon("mail")}<b>${vault.items.length ? "Nenhum resultado" : "Nenhum e-mail"}</b>${!vault.items.length ? btn("add", "Adicionar e-mail", "plus") : ""}</div>`;
}
const alerts = () =>
  localStorage.getItem("arq-alert-" + user.uid) === "1" &&
  window.Notification?.permission === "granted";
function render() {
  if (!vault) return;
  let a = vault.items,
    items = ["Em espera", "Prontos", "Usados"],
    names = ["Início", "Pastas", "Adicionar", "Metas", "Ajustes"],
    ids = ["home", "folder", "add", "clock", "settings"];
  const focus = $("#q") === document.activeElement;
  const header = `<header class="row"><img src="icon.svg" width="38" alt=""><h2>Arquiver</h2>${btn("lock", "Bloquear", "lock", "round")}</header>`;
  const stats = `<section class="hero"><div class="row"><b>Meus e-mails</b><span>${online ? "● Online" : "Sem conexão"}</span></div><div class="stats">${items.map((s, j) => `<button data-do="filter:${j}"><strong>${a.filter((i) => state(i) === s).length}</strong>${s}</button>`).join("")}</div></section>`;
  let html =
    view === "settings"
      ? `<h1>Ajustes</h1><article><b>${esc(user.displayName || "Conta Google")}</b><p>${esc(user.email)}</p><span>${online ? "Conectado" : "Sem conexão"} · Revisão ${rev}</span></article><article class="options">${btn("alerts", "Avisos de metas · " + (alerts() ? "Ativos" : "Desativados"), "clock")}${btn("testNotice", "Testar notificação", "bell")}${install ? btn("install", "Instalar Arquiver", "plus") : ""}${btn("lock", "Bloquear cofre", "lock")}${btn("exit", "Sair da conta", "x")}</article><p>${remembered ? "Acesso salvo neste dispositivo. Bloqueie o cofre para remover." : "Bloqueio após 5 minutos sem uso."}</p><p>ARQ.25.12.26#3</p>`
      : view === "folder"
        ? foldersView()
        : `${view === "home" ? stats : "<h1>Metas</h1>"}<div class="search">${icon("search")}<input id="q" type="search" placeholder="Buscar e-mail, pasta ou tag" value="${esc(query)}"></div>
 <div class="tabs">${["", ...items.slice(0, view === "home" ? 3 : 2)].map((s, j) => btn("filter:" + (j - 1), s || "Todos", "", s === filter ? "active" : "")).join("")}</div>${folder ? btn("clear", folder, "x") : ""}<section id="list"></section>`;
  main.innerHTML =
    header +
    html +
    `<nav>${ids.map((v, j) => btn(v, names[j], j === 2 ? "plus" : v, j === 2 ? "round" : view === v ? "selected" : "")).join("")}</nav>`;
  list();
  if ($("#q")) {
    $("#q").oninput = (e) => {
      query = e.target.value;
      list();
    };
    if (focus) $("#q").focus();
  }
  notify();
}
const colors = [
  "#385ADB",
  "#8144CE",
  "#BC3788",
  "#D12E50",
  "#BD510C",
  "#997009",
  "#348034",
  "#008571",
  "#087EAC",
  "#46536D",
];
const colorNames = [
  "Azul",
  "Violeta",
  "Rosa",
  "Vermelho",
  "Laranja",
  "Ouro",
  "Verde",
  "Turquesa",
  "Oceano",
  "Grafite",
];
function appearance(name) {
  const style = vault.styles?.find((s) => s.name === name);
  return {
    symbol: Object.hasOwn(choices, style?.symbol) ? style.symbol : "folder",
    color: colors.includes(style?.color) ? style.color : colors[0],
  };
}
function foldersView() {
  const grid = localStorage.getItem("arq-grid") === "1";
  const cards = vault.folders
    .map((s, j) => {
      const { color, symbol } = appearance(s),
        count = vault.items.filter((i) => i.folder === s).length;
      return `<article style="--tone:${color}"><button class="openFolder" data-do="open:${j}"><i>${shapes[symbol]}</i><b>${esc(s)}</b><span>${count} ${count === 1 ? "item" : "itens"}</span></button>${btn("rename:" + j, "Editar pasta", "edit", "round")}</article>`;
    })
    .join("");
  return `<div class="row"><h1>Pastas</h1><div class="switcher">${["list", "layout-grid"].map((ic, n) => `<button data-do="layout:${n}" aria-label="${n ? "Grade" : "Lista"}" aria-pressed="${Number(grid) === n}">${shapes[ic]}</button>`).join("")}</div>${btn("new", "Nova pasta", "plus")}</div><section class="folders ${grid ? "grid" : ""}">${cards || "<p>Nenhuma pasta</p>"}</section>`;
}
function styleOptions(name) {
  const { color, symbol } = appearance(name);
  return `<fieldset><legend>Cor</legend><div class="palette">${colors.map((c, n) => `<label style="--tone:${c}"><input type="radio" aria-label="${colorNames[n]}" name="color" value="${c}" ${c === color ? "checked" : ""}><i>${icon("check")}</i></label>`).join("")}</div></fieldset>
 <fieldset><legend>Ícone</legend><div class="symbols" style="--tone:${color}">${Object.entries(
   choices,
 )
   .map(
     ([id, title]) =>
       `<label title="${title}"><input type="radio" aria-label="${title}" name="symbol" value="${id}" ${id === symbol ? "checked" : ""}><i>${shapes[id]}</i></label>`,
   )
   .join("")}</div></fieldset>`;
}
function setupChoices() {
  const folderInput = $("[name=folder]"),
    tags = $("[name=tags]");
  const tagsArray = () =>
    tags.value
      .split(",")
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean);
  const values = [...new Set(vault.items.flatMap((i) => i.tags))];
  for (const [input, opts] of [
    [folderInput, vault.folders],
    [tags, values],
  ]) {
    const single = input === folderInput,
      row = document.createElement("div");
    row.className = "picks";
    if (!opts.length) continue;
    input.closest("label").after(row);
    function update() {
      const active = single ? [input.value.trim()] : tagsArray();
      for (const b of row.children)
        b.setAttribute("aria-pressed", active.includes(b.value));
    }
    for (const value of opts) {
      const b = document.createElement("button");
      b.type = "button";
      b.value = value;
      if (single) {
        const a = appearance(value);
        b.innerHTML = shapes[a.symbol];
        b.style.setProperty("--tone", a.color);
      }
      b.append((single ? "" : "#") + value);
      b.onclick = () => {
        if (single) input.value = input.value === value ? "" : value;
        else {
          const list = tagsArray(),
            next = (
              list.includes(value)
                ? list.filter((t) => t !== value)
                : [...list, value]
            ).join(", ");
          if (next.length > 200)
            return toast("Limite de 200 caracteres em tags.");
          input.value = next;
        }
        update();
      };
      row.append(b);
    }
    input.oninput = update;
    update();
  }
}
function showPassword(show) {
  const b = $("[data-do=show]");
  $("#pass").type = show ? "text" : "password";
  b.innerHTML = show ? icon("eye") : shapes["eye-off"];
  b.setAttribute("aria-label", show ? "Ocultar senha" : "Mostrar senha");
  b.setAttribute("aria-pressed", String(show));
}
function splitCredential(raw) {
  const pair = raw
    .replace(/[\r\n]+$/, "")
    .match(/^([^\s:|;]+)\s*?[:|;\t](.+)$/u);
  if (!pair && /[\s:|;]/.test(raw.trim()))
    throw Error("Use login:senha ou preencha os dois campos separados.");
  const login = pair ? pair[1] : raw.trim();
  if (!login || login.length > 254 || pair?.[2].length > 512)
    throw Error("Confira o login e o tamanho da senha.");
  return [login, pair?.[2]];
}
function credentialPaste(e) {
  const raw = e.clipboardData.getData("text/plain");
  if (!/[\s:|;]/.test(raw)) return;
  e.preventDefault();
  try {
    const [login, password] = splitCredential(raw);
    if (password && $("#pass").value && $("#pass").value !== password)
      return toast("Limpe a senha atual para substituir a credencial.");
    e.target.value = login;
    if (password) {
      showPassword(false);
      $("#pass").value = password;
    }
  } catch (err) {
    toast(err.message);
  }
}
async function testNotification() {
  if (!window.Notification || !navigator.serviceWorker)
    return toast("Notificações indisponíveis neste navegador.");
  try {
    const permission =
      Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
    if (permission !== "granted")
      return toast(
        "Permita notificações do Arquiver nas configurações do navegador.",
      );
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.active)
      return toast("Reabra o app com internet e tente de novo.");
    await reg.showNotification("Arquiver", {
      body: "Teste • Um e-mail atingiu a meta.",
      icon: "./192.png",
      tag: "arq-test",
    });
    toast("Notificação de teste enviada.");
  } catch {
    toast("Confira as permissões de notificação do navegador.");
  }
}

function localDate(t) {
  let d = new Date(t);
  return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function item(i) {
  const x = i || { start: Date.now(), days: 5, folder, tags: [] };
  form(
    i ? "Editar registro" : "Novo registro",
    `
 <label>E-mail / credencial<input type="text" spellcheck="false" name="email" autocomplete="off" autocapitalize="none" maxlength="767" required placeholder="E-mail ou login:senha" value="${esc(x.email)}"></label>
 <label>Senha <span>opcional</span><div class="row"><input type="password" id="pass" name="password" autocomplete="new-password" maxlength="512" value="${esc(x.password)}">${btn("show", "Mostrar senha", "eye-off", "round")}${btn("password", "Copiar senha", "copy", "round")}</div></label>
 <div class="fields"><label>Início<input type="datetime-local" required name="start" value="${localDate(x.start)}" max="${localDate(Date.now())}"></label><label>Meta (dias)<input type="number" inputmode="numeric" min="0" max="36500" placeholder="Sem meta" name="days" value="${x.days || ""}"></label></div>
 <label>Pasta<input name="folder" placeholder="Escolher ou criar" maxlength="48" value="${esc(x.folder)}"></label>
 <label>Tags<input name="tags" maxlength="200" placeholder="Separe por vírgula" value="${esc(x.tags.join(", "))}"></label>
 ${i ? `<div class="row"><label class="used"><input type="checkbox" name="used" ${x.used ? "checked" : ""}>Já usado</label>${btn("delete:" + i.id, "Excluir", "", "danger")}</div>` : ""}`,
    async (v) => {
      let data = structuredClone(vault),
        [email, secret] = splitCredential(v.email),
        start = new Date(v.start).getTime();
      if (secret && v.password && secret !== v.password)
        throw Error("As senhas estão diferentes.");
      if (
        data.items.some(
          (y) =>
            y.id !== i?.id && y.email.toLowerCase() === email.toLowerCase(),
        )
      )
        throw Error("Este login já existe.");
      if (!Number.isFinite(start) || start > Date.now())
        throw Error("Confira a data de início.");
      const entry = {
        email,
        start,
        password: secret ?? v.password,
        days: Number(v.days),
        tags: [
          ...new Set(
            v.tags
              .split(",")
              .map((t) => t.trim().replace(/^#/, ""))
              .filter(Boolean),
          ),
        ],
        folder: v.folder.trim(),
        id: i?.id || crypto.randomUUID(),
        used: !!v.used,
      };
      if (entry.folder && !data.folders.includes(entry.folder))
        data.folders.push(entry.folder);
      if (i) data.items = data.items.map((y) => (y.id === i.id ? entry : y));
      else data.items.unshift(entry);
      await commit(data);
      if (!i && vault) {
        view = "home";
        folder = query = filter = "";
        render();
      }
    },
  );
  setupChoices();
  showPassword(false);
  $("[name=email]").onpaste = credentialPaste;
}
function folderForm(j) {
  const s = vault.folders[j];
  form(
    s ? "Editar pasta" : "Nova pasta",
    `<label>Nome<input name="name" maxlength="48" required value="${esc(s)}"></label>${styleOptions(s)}${s ? btn("remove:" + j, "Excluir pasta", "", "danger") : ""}`,
    (v) => {
      const name = v.name.trim(),
        d = structuredClone(vault);
      if (
        !name ||
        d.folders.some((t) => t !== s && t.toLowerCase() === name.toLowerCase())
      )
        throw Error("Escolha outro nome.");
      if (s) {
        d.folders[j] = name;
        for (const y of d.items) if (y.folder === s) y.folder = name;
      } else d.folders.push(name);
      d.styles = (d.styles || []).filter(
        (a) => a.name !== s && a.name !== name,
      );
      d.styles.push({ name, color: v.color, symbol: v.symbol });
      return commit(d);
    },
  );
  modal.onchange = (e) => {
    if (e.target.name === "color")
      $(".symbols").style.setProperty("--tone", e.target.value);
  };
}
async function copy(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast("Copiado");
  } catch {
    toast("Selecione e copie no formulário.");
  }
}
function notify() {
  if (!vault || !alerts() || !navigator.serviceWorker) return;
  let count = 0;
  for (const i of vault.items)
    if (done(i) && !i.used) {
      const id = "arq-goal-" + i.id + "-" + i.start + "-" + i.days;
      if (!localStorage.getItem(id)) {
        count++;
        localStorage.setItem(id, "1");
      }
    }
  if (count)
    navigator.serviceWorker.ready
      .then((r) =>
        r.showNotification("Arquiver", {
          body:
            count === 1
              ? "Um e-mail atingiu a meta."
              : count + " e-mails atingiram a meta.",
          icon: "./192.png",
          tag: "arq-goal",
        }),
      )
      .catch(() => toast("Confira a permissão de notificações."));
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-do]");
  if (!b || busy) return;
  const [act, id] = b.dataset.do.split(":"),
    i = vault?.items.find((x) => x.id === id);
  if (act === "google") {
    b.disabled = true;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      b.disabled = false;
      toast(
        err.code === "auth/popup-blocked"
          ? "Permita pop-ups para entrar."
          : "Login interrompido. Tente de novo.",
      );
    }
    return;
  }
  if (act === "exit") {
    await manualLock();
    await signOut(auth);
    return;
  }
  if (!vault) return;
  if (["home", "folder", "clock", "settings", "open"].includes(act)) {
    view = act === "open" ? "home" : act;
    folder = act === "open" ? vault.folders[id] : "";
    filter = query = "";
    render();
    scrollTo(0, 0);
  } else if (act === "close") close();
  else if (act === "lock") await manualLock();
  else if (act === "filter") {
    filter = ["Em espera", "Prontos", "Usados"][id] || "";
    render();
  } else if (act === "clear") {
    folder = "";
    render();
  } else if (act === "copy") copy(i.email);
  else if (act === "add" || act === "item") item(i);
  else if (act === "new" || act === "rename") folderForm(id);
  else if (act === "testNotice") await testNotification();
  else if (act === "layout") {
    localStorage.setItem("arq-grid", id);
    render();
  } else if (act === "show") showPassword($("#pass").type === "password");
  else if (act === "password") copy($("#pass").value);
  else if (act === "delete" || act === "remove") {
    if (editing !== rev) {
      close();
      toast("Registro atualizado. Abra de novo.");
      return;
    }
    const d = structuredClone(vault);
    if (i) d.items = d.items.filter((x) => x.id !== id);
    else {
      const s = d.folders.splice(+id, 1)[0];
      d.styles = d.styles?.filter((a) => a.name !== s);
      for (const y of d.items) if (y.folder === s) y.folder = "";
    }
    form(
      i ? "Excluir e-mail?" : "Excluir pasta?",
      i ? "<p>" + esc(i.email) + "</p>" : "<p>Os e-mails serão mantidos.</p>",
      () => commit(d),
      "Confirmar exclusão",
    );
  } else if (act === "alerts") {
    const name = "arq-alert-" + user.uid;
    if (alerts()) localStorage.removeItem(name);
    else if (
      window.Notification &&
      (await Notification.requestPermission()) === "granted"
    )
      localStorage.setItem(name, "1");
    else toast("Permita notificações no navegador.");
    render();
  } else if (act === "install" && install) {
    await install.prompt();
    install = null;
    render();
  }
});
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  install = e;
  if (vault) render();
});
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => toast("Falha na instalação. Reabra com internet."));
function tick() {
  if (!vault) return;
  if (!remembered && Date.now() - last >= 300000) {
    lock();
    return;
  }
  if ($("#q") && document.activeElement === $("#q")) {
    list();
    notify();
    return;
  }
  render();
}
for (const ev of ["pointerdown", "keydown", "input"])
  document.addEventListener(
    ev,
    () => {
      if (vault && !remembered && Date.now() - last >= 300000) lock();
      last = Date.now();
    },
    { capture: true },
  );
setInterval(tick, 15000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) tick();
  else if ($("#pass")) showPassword(false);
});
window.addEventListener("pagehide", () => {
  if (vault && !remembered) lock();
});

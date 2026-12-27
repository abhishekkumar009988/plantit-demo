"use strict";

// A browser-only teaching model. All orders, messages and receipts are invented.
const nursery = ["Basil", "Mint", "Aloe", "Fern", "Sage"];
const makePool = () => nursery.map(name => ({name, online: true, left: 1}));
const nextPhone = pool => pool.find(p => p.online && p.left > 0);

function requestOnce(pool, request, previous) {
  // The UI only offers a retry of the last request, not a general idempotency store.
  if (previous && previous.request === request) return previous;
  return route(pool, request);
}

function route(pool, request) {
  const phone = nextPhone(pool);
  if (!phone) return {request, result: "Held", phone: null};
  phone.left -= 1;
  return {request, result: "Routed", phone: phone.name};
}

const orders = [
  {ref: "GDN-41", item: "Basil starter kit", paise: 45000, shop: "Garden"},
  {ref: "GDN-42", item: "Fern starter kit", paise: 45000, shop: "Garden"}
];
const cashbook = () => new Map();
function receipt(order, mode) {
  const r = {...order, utr: "TEST-" + order.ref.slice(-2)};
  if (mode === "reference") r.ref = orders.find(o => o.ref !== order.ref).ref;
  if (mode === "amount") r.paise -= 100;
  if (mode === "shop") r.shop = "Other shop";
  if (mode === "repeat") r.utr = "TEST-" + orders.find(o => o.ref !== order.ref).ref.slice(-2);
  return r;
}

// The reviewer explicitly confirms an independent, fictional bank entry.
// A UTR identifies a bank transfer. The order reference identifies a checkout.
function decide(book, order, credit, reviewed) {
  if (book.has(order.ref)) return "Already matched";
  if (!reviewed) return "Review required";
  if (credit.ref !== order.ref) return "Reference mismatch";
  if (credit.shop !== order.shop) return "Payee mismatch";
  if (credit.paise !== order.paise) return "Amount mismatch";
  if (!credit.utr) return "Missing UTR";
  if ([...book.values()].includes(credit.utr)) return "UTR already used";
  book.set(order.ref, credit.utr);
  return "Matched";
}

function checks() {
  const results = [];
  const check = (title, pass) => results.push({title, pass});
  const p = makePool();
  const events = Array.from({length: 6}, (_, i) => route(p, i + 1));
  check("Five requests use five phones in priority order",
    nursery.every((name,i) => events[i].phone === name));
  check("The sixth request waits when all quotas are spent", events[5].result === "Held");
  check("Quota never goes below zero", p.every(x => x.left === 0));
  const q = makePool();
  q[0].online = false;
  check("An offline phone is skipped", route(q, 1).phone === "Mint" && q[0].left === 1);
  q[0].online = true;
  check("A returning phone retains unused quota", route(q, 2).phone === "Basil");
  q[0].online = false;
  q[0].online = true;
  check("Reconnecting cannot restore spent quota", route(q, 3).phone === "Aloe");
  const fresh = makePool();
  const first = requestOnce(fresh,1);
  check("Retrying the last request consumes no extra quota",
    requestOnce(fresh,1,first) === first && nextPhone(fresh).name === "Mint");
  const ledger = cashbook(), [a,b] = orders;
  const inspect = (o,mode,ok=true) => decide(ledger,o,receipt(o,mode),ok);
  check("An unreviewed reference cannot confirm a payment", inspect(a,"match",false) === "Review required");
  check("Equal amounts cannot override different order IDs", inspect(a,"reference") === "Reference mismatch");
  check("A different amount fails", inspect(a,"amount") === "Amount mismatch");
  check("A different payee fails", inspect(a,"shop") === "Payee mismatch");
  check("A missing transfer ID fails", decide(ledger,a,{...a,utr:""},true) === "Missing UTR");
  check("Rejected matches leave the ledger empty", ledger.size === 0);
  check("An approved credit matches one order", inspect(a,"match") === "Matched");
  check("A retry cannot settle the same order twice", inspect(a,"match") === "Already matched");
  check("A second order cannot reuse a transfer ID", inspect(b,"repeat") === "UTR already used" && ledger.size === 1);
  check("A second valid transfer settles the second order", inspect(b,"match") === "Matched" && ledger.size === 2);
  return results;
}

// Optional offline report for Node.js 24. Browser visitors never need a database.
function report() {
  const {DatabaseSync} = require("node:sqlite");
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE phones (name TEXT PRIMARY KEY);
      CREATE TABLE attempts (scenario TEXT, seq INTEGER, phone TEXT REFERENCES phones(name),
        outcome TEXT, PRIMARY KEY (scenario, seq));
    `);
    const addPhone = db.prepare("INSERT INTO phones VALUES (?)");
    for (const name of nursery) addPhone.run(name);
    const insert = db.prepare("INSERT INTO attempts VALUES (?,?,?,?)");
    for (const offline of [false,true]) {
      const pool = makePool();
      pool[0].online = !offline;
      for (let i=1; i<=6; i++) {
        const e = route(pool,i);
        insert.run(offline ? "Basil offline" : "All online",i,e.phone,e.result);
      }
    }
    // An unused phone must still appear with a count of zero.
    console.table(db.prepare(`
      SELECT p.name, count(a.seq) AS routed
      FROM phones p LEFT JOIN attempts a
        ON p.name = a.phone AND a.scenario = 'Basil offline'
      GROUP BY p.name ORDER BY p.name
    `).all());
    // Held requests have a NULL phone, so aggregate them from attempts.
    const rows = db.prepare(`
      SELECT scenario, outcome, count(*) AS total,
        sum(count(*)) OVER (PARTITION BY scenario) AS requests
      FROM attempts GROUP BY scenario, outcome ORDER BY scenario, outcome
    `).all();
    console.table(rows);
    if (rows.length !== 4 || rows.some(r => r.requests !== 6 ||
        r.total !== (r.outcome === "Held" ? (r.scenario === "All online" ? 1 : 2) :
        (r.scenario === "All online" ? 5 : 4)))) throw Error("Unexpected routing totals");
  } finally { db.close(); }
}

if (typeof document === "undefined" && typeof module !== "undefined") {
  const results = checks();
  for (const r of results) console.log(r.pass ? "PASS" : "FAIL", r.title);
  if (results.some(r => !r.pass)) process.exitCode = 1;
  else if (process.argv.includes("--report")) report();
} else {
  start();
}

function start(){
  const by = id => document.getElementById(id);
  const tabs = [...document.querySelectorAll("nav button")];
  function openTab(active) {
    for (const tab of tabs) {
      tab.setAttribute("aria-pressed",tab === active);
      by(tab.dataset.panel).hidden = tab !== active;
    }
  }
  for (const tab of tabs) tab.onclick = () => openTab(tab);

  let phones, count, events, routed, last;
  const phoneButtons = nursery.map((name,i) => {
    const button = document.createElement("button");
    button.className = "phone";
    button.innerHTML = `<span class="glass"><span class="signal">▂▄▆</span><span class="sim">SIM ${i+1}</span>
      <svg viewBox="0 0 90 82" aria-hidden="true"><use href="#plant${i}"/></svg>
      <span class="label"></span></span><strong>${name}</strong><span class="small"></span>`;
    button.onclick = () => {
      const p = phones[i];
      p.online = !p.online;
      update(p.name + (p.online ? " is back online." : " is offline. Its quota is unchanged."));
    };
    by("rack").append(button);
    return button;
  });
  function update(msg){
    const next = nextPhone(phones);
    phoneButtons.forEach((b,i) => {
      const p = phones[i];
      const state = !p.online ? "Offline" : !p.left ? "Limit hit" : next === p ? "Next up" : "Ready";
      b.dataset.state = state;
      b.setAttribute("aria-pressed",p.online);
      b.setAttribute("aria-label",p.name + " SIM " + (i+1) + ", " + state + ". Turn " + (p.online ? "off" : "on"));
      b.querySelector(".label").textContent = state;
      b.querySelector(".small").textContent = p.left + " of 1 left";
    });
    by("routeMsg").textContent = msg;
    by("tally").textContent = routed + " routed · " + (count-routed) + " held";
    by("recent").replaceChildren();
    for (const row of events.slice(-6).reverse()){
      const line = document.createElement("li");
      line.textContent = "#" + row.request + "  " + (row.phone || "Held");
      if (!row.phone) line.className = "hold";
      by("recent").append(line);
    }
    by("idle").hidden = events.length > 0;
    by("retry").disabled = !last;
  }
  function issue(n){
    for (let i=0;i<n;i++){
      last = requestOnce(phones,++count,last);
      events.push(last);
      if (last.phone) routed++;
    }
    events = events.slice(-6);
    const remaining = nextPhone(phones);
    update(last.phone ? "Request #" + count + " used " + last.phone + ". " +
      (remaining ? remaining.name + " is next." : "No online SIM has quota left.") :
      "Request #" + count + " held. No online SIM has quota left. Restore an unused phone or start a new day.");
  }
  function resetPool(){
    phones = makePool();count = routed = 0;events = [];last = null;
    update("Basil is first in line. Try six requests to see the daily limit.");
  }
  by("one").onclick = () => issue(1);
  by("six").onclick = () => issue(6);
  by("retry").onclick = () => {
    const row = requestOnce(phones, count, last);
    update("Request #" + row.request + " already recorded. No new quota used.");
  };
  by("newDay").onclick = resetPool;
  resetPool();

  let book = cashbook();
  const money = n => "₹" + (n/100).toFixed(2);
  const selected = () => orders[Number(by("order").value)];
  const getCredit = () => receipt(selected(),by("scenario").value);
  function refresh(){
    const order = selected(), credit = getCredit();
    by("ref").textContent = order.ref;
    by("price").textContent = money(order.paise);
    by("bankRef").textContent = credit.ref;
    by("bankValue").textContent = money(credit.paise);
    by("bankShop").textContent = credit.shop;
    by("utr").textContent = credit.utr;
    by("reviewed").checked = false;
    by("paymentMsg").textContent = book.has(order.ref) ? "Already matched. Choose the other order or reset." :
      "Compare the order to the simulated bank credit before you approve it.";
    by("totals").textContent = book.size + " of 2 orders matched";
    by("confirm").disabled = book.has(order.ref);
  }
  by("order").onchange = by("scenario").onchange = refresh;
  by("confirm").onclick = () => {
    const result = decide(book,selected(),getCredit(),by("reviewed").checked);
    const success = result === "Matched";
    if (success) refresh();
    by("paymentMsg").textContent = result + ". " + (success ? (book.size === 2 ? "Both orders have separate transfers." : "Try the other order with the same UTR.") :
      result === "Review required" ? "Check the review box after comparing both records." : "Order remains unpaid.");
  };
  by("clear").onclick = () => {
    book = cashbook();
    by("order").selectedIndex = by("scenario").selectedIndex = 0;
    refresh();
  };
  refresh();

  function runChecks(){
    const list = checks();
    by("checkStatus").textContent = list.filter(r=>r.pass).length + " of " + list.length + " checks passed";
    by("results").replaceChildren();
    list.forEach(r=>{
      const li = document.createElement("li");
      li.textContent = (r.pass ? "✓  " : "Failed · ") + r.title;
      by("results").append(li);
    });
  }
  by("again").onclick = runChecks;
  runChecks();
}

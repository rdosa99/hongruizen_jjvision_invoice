"use strict";

const APP_TITLE = "홍루이젠 전주비전대점 거래명세서";
const SUPPLIER = {
  reg_no: "508-08-94051",
  company1: "홍루이젠",
  company2: "전주비전대점",
  owner: "이은주",
  address: "전북 전주시 천잠로 235, 창조관동 1층 102A호",
  business_type: "도매 및 소매업",
  business_item1: "샌드위치 및 빵류",
  business_item2: "과자류 및 당류 소매업",
};

const LS_PRICES = "hrz_prices_v1";
const LS_STAMP = "hrz_stamp_v1";
const FONT_NAME = "Nanum";
const FONT_FILE = "NanumGothic-Regular.ttf";

// ---------------- Utilities ----------------
function money(v) {
  const n = Math.round(Number(v) || 0);
  return n.toLocaleString("en-US");
}

function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseDateStr(s) {
  // <input type=date> already gives YYYY-MM-DD
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  if (!m) throw new Error("거래일은 예: 2026-08-18 형식으로 입력해 주세요.");
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// ---------------- Storage ----------------
// 기본 가격표(prices.default.json)를 바꿀 때마다 이 값을 올립니다.
// 값이 오르면 기기에 저장된 가격표의 같은 상품명 가격을 새 기본값으로 바꿉니다.
// 기기에서 직접 추가한 품목은 그대로 둡니다.
const PRICES_VERSION = "2026-12-02";
const LS_PRICES_VERSION = "hrz_prices_version";
// 판매를 중단해 기기에 저장된 가격표에서도 지울 품목입니다.
const REMOVED_ITEMS = new Set(["에그맛살", "초코크림아이슈", "오리지널에그롤", "리얼펑리수", "수제아몬드쿠키(플레인)", "수제아몬드쿠키(초코)"]);

async function loadItems() {
  const raw = localStorage.getItem(LS_PRICES);
  let stored = null;
  if (raw) {
    try { stored = JSON.parse(raw); } catch (e) { stored = null; }
  }
  if (stored && localStorage.getItem(LS_PRICES_VERSION) === PRICES_VERSION) {
    return stored;
  }
  const res = await fetch("assets/prices.default.json", { cache: "no-store" });
  const defaults = await res.json();
  let items = defaults;
  if (stored) {
    const newPrice = new Map(defaults.map((d) => [d.name, d.price]));
    items = stored.filter((it) => !REMOVED_ITEMS.has(it.name)).map((it) => (newPrice.has(it.name) ? { ...it, price: newPrice.get(it.name) } : it));
  }
  localStorage.setItem(LS_PRICES, JSON.stringify(items));
  localStorage.setItem(LS_PRICES_VERSION, PRICES_VERSION);
  return items;
}

function saveItems(items) {
  localStorage.setItem(LS_PRICES, JSON.stringify(items));
}

async function loadStampDataUrl() {
  const raw = localStorage.getItem(LS_STAMP);
  if (raw) return raw;
  const res = await fetch("assets/stamp.default.png");
  const blob = await res.blob();
  return blobToDataURL(blob);
}

function saveStampDataUrl(dataUrl) {
  localStorage.setItem(LS_STAMP, dataUrl);
}

// ---------------- App State ----------------
const state = {
  items: [],
  stampDataUrl: null,
  fontBase64: null,
};

// ---------------- Tabs ----------------
function initTabs() {
  const btns = document.querySelectorAll(".tab-btn");
  btns.forEach((btn) => {
    btn.addEventListener("click", () => {
      btns.forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab;
      document.getElementById(`tab-${tab}`).classList.add("active");
      if (tab === "preview") refreshPreview();
    });
  });
}

// ---------------- 품목별 가격표 ----------------
function refreshPriceList() {
  const ul = document.getElementById("price-list");
  ul.innerHTML = "";
  state.items.forEach((it, idx) => {
    const li = document.createElement("li");
    li.className = "price-item";
    li.innerHTML = `
      <span class="cat">${escapeHtml(it.category || "")}</span>
      <span class="name">${escapeHtml(it.name || "")}</span>
      <span class="price">${money(it.price || 0)}원</span>
    `;
    li.addEventListener("click", () => openPriceEditModal(idx));
    ul.appendChild(li);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function openPriceEditModal(idx) {
  const it = state.items[idx];
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal-sheet">
      <h3>품목 수정</h3>
      <label>구분 <input type="text" id="m-cat" value="${escapeAttr(it.category || "")}" /></label>
      <label>상품명 <input type="text" id="m-name" value="${escapeAttr(it.name || "")}" /></label>
      <label>판매가 <input type="number" id="m-price" inputmode="numeric" value="${Number(it.price) || 0}" /></label>
      <div class="modal-actions">
        <button class="btn danger" id="m-delete">삭제</button>
        <button class="btn" id="m-cancel">취소</button>
        <button class="btn primary" id="m-save">저장</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
  backdrop.querySelector("#m-cancel").addEventListener("click", close);
  backdrop.querySelector("#m-delete").addEventListener("click", () => {
    if (!confirm("이 품목을 삭제할까요?")) return;
    state.items.splice(idx, 1);
    refreshPriceList();
    close();
  });
  backdrop.querySelector("#m-save").addEventListener("click", () => {
    const cat = backdrop.querySelector("#m-cat").value.trim();
    const name = backdrop.querySelector("#m-name").value.trim();
    const price = Number(backdrop.querySelector("#m-price").value);
    if (!name) { alert("상품명을 입력해 주세요."); return; }
    if (Number.isNaN(price)) { alert("판매가는 숫자로 입력해 주세요."); return; }
    state.items[idx] = { category: cat, name, price };
    refreshPriceList();
    close();
  });
  document.body.appendChild(backdrop);
}

function escapeAttr(s) {
  return String(s).replace(/"/g, "&quot;");
}

function initPriceTab() {
  document.getElementById("btn-price-add").addEventListener("click", () => {
    state.items.push({ category: "", name: "새 품목", price: 0 });
    refreshPriceList();
    openPriceEditModal(state.items.length - 1);
  });
  document.getElementById("btn-price-save").addEventListener("click", () => {
    const names = state.items.map((x) => (x.name || "").trim()).filter(Boolean);
    if (new Set(names).size !== names.length) {
      alert("같은 상품명이 중복되어 있습니다.");
      return;
    }
    saveItems(state.items);
    updateAllRowCombos();
    alert("품목별 가격표를 저장했습니다.");
  });
}

// ---------------- 거래 정보 ----------------
let tradeRows = [];
let rowSeq = 0;

function productNames() {
  return state.items.filter((x) => x.name).map((x) => x.name);
}

function priceMap() {
  const m = {};
  state.items.forEach((x) => { if (x.name) m[x.name] = Number(x.price) || 0; });
  return m;
}

function addTradeRow() {
  const id = ++rowSeq;
  const wrap = document.createElement("div");
  wrap.className = "trade-row";
  wrap.dataset.id = id;

  const noSpan = document.createElement("span");
  noSpan.className = "row-no";

  const select = document.createElement("select");
  select.className = "row-item";
  const blankOpt = document.createElement("option");
  blankOpt.value = "";
  blankOpt.textContent = "품목 선택";
  select.appendChild(blankOpt);
  productNames().forEach((name) => {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  });

  const qty = document.createElement("input");
  qty.type = "number";
  qty.className = "row-qty";
  qty.inputMode = "numeric";
  qty.placeholder = "수량";

  const unit = document.createElement("span");
  unit.className = "row-unit";
  unit.textContent = "-";

  const amount = document.createElement("span");
  amount.className = "row-amount";
  amount.textContent = "-";

  const del = document.createElement("button");
  del.type = "button";
  del.className = "row-del";
  del.textContent = "삭제";

  wrap.append(noSpan, select, qty, unit, amount, del);
  document.getElementById("trade-rows").appendChild(wrap);

  const row = { id, el: wrap, select, qty, unit, amount };
  tradeRows.push(row);

  select.addEventListener("change", () => recalcRow(row));
  qty.addEventListener("input", () => recalcRow(row));
  del.addEventListener("click", () => removeTradeRow(row));

  renumberRows();
  return row;
}

function removeTradeRow(row) {
  if (tradeRows.length <= 1) return;
  row.el.remove();
  tradeRows = tradeRows.filter((r) => r !== row);
  renumberRows();
  recalcTotal();
}

function renumberRows() {
  tradeRows.forEach((r, i) => { r.noSpan = r.el.querySelector(".row-no"); r.noSpan.textContent = String(i + 1); });
}

function updateAllRowCombos() {
  const names = productNames();
  tradeRows.forEach((r) => {
    const current = r.select.value;
    r.select.innerHTML = "";
    const blankOpt = document.createElement("option");
    blankOpt.value = "";
    blankOpt.textContent = "품목 선택";
    r.select.appendChild(blankOpt);
    names.forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      r.select.appendChild(opt);
    });
    if (names.includes(current)) r.select.value = current;
  });
}

function recalcRow(row) {
  const pm = priceMap();
  const name = row.select.value;
  if (name && pm[name] !== undefined) {
    const p = pm[name];
    row.unit.textContent = money(p);
    const q = parseInt(row.qty.value || "0", 10);
    row.amount.textContent = q > 0 ? money(p * q) : "-";
  } else {
    row.unit.textContent = "-";
    row.amount.textContent = "-";
  }
  recalcTotal();
}

function recalcTotal() {
  const pm = priceMap();
  let total = 0;
  tradeRows.forEach((r) => {
    const name = r.select.value;
    const q = parseInt(r.qty.value || "0", 10) || 0;
    if (name && pm[name] !== undefined && q > 0) total += pm[name] * q;
  });
  if (document.getElementById("delivery-enabled").checked) {
    const d = parseInt((document.getElementById("delivery-fee").value || "0").toString().replace(/,/g, ""), 10) || 0;
    if (d > 0) total += d;
  }
  document.getElementById("total-amount").textContent = `${money(total)} 원`;
}

function collectTradeData() {
  const customer = document.getElementById("customer").value.trim();
  if (!customer) throw new Error("거래업체명을 입력해 주세요.");
  const dt = parseDateStr(document.getElementById("trade-date").value);
  const pm = priceMap();
  const lines = [];

  tradeRows.forEach((r, idx) => {
    const name = r.select.value.trim();
    const qtyTxt = (r.qty.value || "").toString().trim();
    if (name || qtyTxt) {
      if (!(name in pm)) throw new Error(`${idx + 1}행의 품목을 가격표에서 선택해 주세요.`);
      const qty = parseInt(qtyTxt, 10);
      if (Number.isNaN(qty)) throw new Error(`${idx + 1}행 수량은 숫자로 입력해 주세요.`);
      if (qty <= 0) throw new Error(`${idx + 1}행 수량은 1 이상이어야 합니다.`);
      const p = pm[name];
      lines.push({ name, qty: String(qty), price: p, amount: p * qty, note: "" });
    }
  });

  if (document.getElementById("delivery-enabled").checked) {
    const feeTxt = document.getElementById("delivery-fee").value.trim();
    if (!feeTxt) throw new Error("배달료 포함을 선택했습니다. 배달료 금액을 입력해 주세요.");
    const d = parseInt(feeTxt.replace(/,/g, ""), 10);
    if (Number.isNaN(d)) throw new Error("배달료는 숫자로 입력해 주세요.");
    if (d < 0) throw new Error("배달료는 0 이상이어야 합니다.");
    if (d) lines.push({ name: "배달료", qty: "1", price: d, amount: d, note: "배달료" });
  }

  if (!lines.length) throw new Error("품목 또는 배달료를 한 줄 이상 입력해 주세요.");
  return { customer, dt, lines };
}

function initTradeTab() {
  document.getElementById("trade-date").value = todayISO();
  for (let i = 0; i < 10; i++) addTradeRow();

  document.getElementById("btn-row-add").addEventListener("click", addTradeRow);

  document.getElementById("delivery-enabled").addEventListener("change", (e) => {
    document.getElementById("delivery-fee-row").classList.toggle("hidden", !e.target.checked);
    recalcTotal();
  });
  document.getElementById("delivery-fee").addEventListener("input", recalcTotal);

  document.getElementById("stamp-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const dataUrl = await blobToDataURL(file);
    state.stampDataUrl = dataUrl;
    saveStampDataUrl(dataUrl);
    document.getElementById("stamp-status").textContent = file.name;
  });

  document.getElementById("btn-go-preview").addEventListener("click", () => {
    document.querySelector('.tab-btn[data-tab="preview"]').click();
  });
}

// ---------------- PDF 생성 (draw_pdf 포팅) ----------------
// A4 = 210mm x 297mm. reportlab 좌표계(y=아래→위)를 jsPDF 좌표계(y=위→아래)로 변환.
const PAGE_W = 210, PAGE_H = 297;
function Y(y) { return PAGE_H - y; }

function buildPdfDoc(customer, dt, lines) {
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS(FONT_FILE, state.fontBase64);
  doc.addFont(FONT_FILE, FONT_NAME, "normal");
  doc.setFont(FONT_NAME, "normal");
  doc.setLineHeightFactor(1);

  const L = 16, R = 210 - 16;
  const T = 297 - 22, B = 24;
  const full_w = R - L;

  function ln(x1, y1, x2, y2, w = 0.55) {
    doc.setLineWidth(w);
    doc.line(x1, Y(y1), x2, Y(y2));
  }
  function tx(x, y, s, sz = 8.5, align = "left") {
    doc.setFont(FONT_NAME, "normal");
    doc.setFontSize(sz);
    doc.text(String(s), x, Y(y), { align });
  }

  doc.setLineWidth(1.05);
  doc.rect(L, Y(T), full_w, T - B);

  const title_bottom = T - 21;
  ln(L, title_bottom, R, title_bottom, 0.8);
  tx(L + 6, T - 8.5, "NO.", 8);
  ln(L + 5, T - 13, L + 49, T - 13, 0.45);
  tx((L + R) / 2, T - 9.5, "거 래 명 세 서", 17, "center");

  const info_top = title_bottom;
  const info_bottom = info_top - 43;
  const left_info_right = L + 78;
  ln(L, info_bottom, R, info_bottom, 0.8);
  ln(left_info_right, info_top, left_info_right, info_bottom, 0.8);

  const dtText = `${dt.year}   년   ${dt.month}   월   ${dt.day}   일`;
  tx(L + 7, info_top - 10, dtText, 8.5);
  tx(L + 39, info_top - 26, customer, 9.5, "center");
  ln(L + 6, info_top - 29, L + 63, info_top - 29, 0.45);
  tx(L + 66, info_top - 27, "귀하", 8);
  tx(L + 5, info_bottom + 4, "아래와 같이 계산합니다.", 8.5);

  const sx = left_info_right;
  const label1 = sx + 30;
  const row1 = info_top - 10;
  const row2 = info_top - 21;
  const row3 = info_top - 31;
  const supply_col = sx + 9;
  ln(supply_col, info_top, supply_col, info_bottom, 0.5);
  ln(label1, info_top, label1, info_bottom, 0.5);
  [row1, row2, row3].forEach((yy) => ln(supply_col, yy, R, yy, 0.5));

  const supplier_center_y = (info_top + info_bottom) / 2;
  const char_gap = 8.3;
  ["공", "급", "자"].forEach((ch, idx) => {
    const y = supplier_center_y + (1 - idx) * char_gap;
    tx(sx + 4.5, y - 2.5, ch, 8.2, "center");
  });

  const labx = supply_col, valx = label1;
  tx((labx + valx) / 2, info_top - 6.6, "등록번호", 7.5, "center");
  tx(valx + (R - valx) / 2, info_top - 6.6, SUPPLIER.reg_no, 8.5, "center");

  tx((labx + valx) / 2, row1 - 7.2, "상호(법인명)", 7.5, "center");
  const company_right = valx + 34;
  const owner_label_right = company_right + 11;
  ln(company_right, row1, company_right, row2, 0.5);
  ln(owner_label_right, row1, owner_label_right, row2, 0.5);
  tx(valx + 17, row1 - 4.5, SUPPLIER.company1, 8, "center");
  tx(valx + 17, row1 - 8.8, SUPPLIER.company2, 8, "center");
  tx((company_right + owner_label_right) / 2, row1 - 7.1, "성명", 7.5, "center");
  const owner_y = row1 - 7.1;
  tx(owner_label_right + 12.5, owner_y, SUPPLIER.owner, 8.5, "center");

  const seal_center_x = R - 8.0;
  tx(seal_center_x, owner_y, "(인)", 8.0, "center");

  if (state.stampDataUrl) {
    try {
      const sw = 15.0, sh = 15.0;
      const seal_center_y = owner_y + 2.4;
      const yBottom = seal_center_y - sh / 2;
      doc.addImage(state.stampDataUrl, "PNG", seal_center_x - sw / 2, Y(yBottom + sh), sw, sh);
    } catch (e) { /* ignore stamp errors, matches python's silent except */ }
  }

  tx((labx + valx) / 2, row2 - 7.0, "사업장주소", 7.5, "center");
  tx(valx + 2, row2 - 7.0, SUPPLIER.address, 7.1);

  tx((labx + valx) / 2, row3 - 7.0, "업 태", 7.5, "center");
  const type_right = valx + 35;
  const item_label_right = type_right + 10;
  ln(type_right, row3, type_right, info_bottom, 0.5);
  ln(item_label_right, row3, item_label_right, info_bottom, 0.5);
  tx(valx + 17.5, row3 - 7.0, SUPPLIER.business_type, 7.5, "center");
  tx((type_right + item_label_right) / 2, row3 - 7.0, "종목", 7.5, "center");
  tx(item_label_right + (R - item_label_right) / 2, row3 - 4.5, SUPPLIER.business_item1, 6.8, "center");
  tx(item_label_right + (R - item_label_right) / 2, row3 - 8.6, SUPPLIER.business_item2, 6.8, "center");

  const total_top = info_bottom;
  const total_bottom = total_top - 13;
  ln(L, total_bottom, R, total_bottom, 0.9);
  const total = lines.reduce((s, r) => s + r.amount, 0);
  tx(L + 5, total_top - 8, "(공급가액+세액)", 8);
  tx(L + 43, total_top - 8, "금", 8.5);
  tx(R - 66, total_top - 8, money(total), 9.5, "right");
  tx(R - 60, total_top - 8, "원   ( ₩", 8);
  tx(R - 6, total_top - 8, money(total) + "   )", 9, "right");

  const table_top = total_bottom;
  const header_h = 10;
  const cols = [L, L + 46, L + 64, L + 78, L + 106, L + 145, R];
  cols.forEach((x) => ln(x, table_top, x, B, 0.5));
  ln(L, table_top - header_h, R, table_top - header_h, 0.8);

  const headers = ["품  목  명", "규 격", "수 량", "단 가", "금 액", "비 고"];
  headers.forEach((h, i) => tx((cols[i] + cols[i + 1]) / 2, table_top - 6.8, h, 8, "center"));

  const body_top = table_top - header_h;
  const body_bottom = B + 8;
  const available = body_top - body_bottom;

  const target_row_h = 7;
  const fit_rows = Math.max(1, Math.round(available / target_row_h));
  const display_rows = Math.max(10, lines.length, fit_rows);
  const row_h = available / display_rows;

  for (let i = 0; i < display_rows; i++) {
    let y2 = body_top - (i + 1) * row_h;
    if (i === display_rows - 1) y2 = body_bottom;
    ln(L, y2, R, y2, 0.38);
    if (i < lines.length) {
      const r = lines[i];
      const fs = r.name.length < 18 ? 7.5 : 6.4;
      const text_y = y2 + row_h * 0.32;
      tx((cols[0] + cols[1]) / 2, text_y, r.name, fs, "center");
      tx((cols[2] + cols[3]) / 2, text_y, r.qty, 8, "center");
      tx(cols[4] - 3, text_y, money(r.price), 8, "right");
      tx(cols[5] - 3, text_y, money(r.amount), 8, "right");
      if (r.note) tx((cols[5] + cols[6]) / 2, text_y, r.note, 7.3, "center");
    }
  }

  ln(L, body_bottom, R, body_bottom, 0.85);
  tx((cols[0] + cols[1]) / 2, B + 2.6, "계", 8, "center");
  tx(cols[5] - 3, B + 2.6, money(total), 8.5, "right");

  return doc;
}


function buildPreviewSvg(customer, dt, lines) {
  // 모바일 브라우저는 blob PDF를 iframe 안에 표시하지 못하는 경우가 많습니다.
  // 화면 미리보기는 브라우저가 기본 지원하는 SVG로 그려 iPhone/Android 모두 표시되게 합니다.
  const L = 16, R = 210 - 16;
  const T = 297 - 22, B = 24;
  const fullW = R - L;
  const sy = (y) => PAGE_H - y;
  const ptToSvg = (pt) => pt * 0.352778;
  const esc = (s) => escapeHtml(String(s));

  const parts = [
    '<svg viewBox="0 0 210 297" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="거래명세서 미리보기">',
    '<rect x="0" y="0" width="210" height="297" fill="#fff"/>'
  ];

  function ln(x1, y1, x2, y2, w = 0.55) {
    parts.push(
      `<line x1="${x1}" y1="${sy(y1)}" x2="${x2}" y2="${sy(y2)}" ` +
      `stroke="#111" stroke-width="${w}" vector-effect="non-scaling-stroke"/>`
    );
  }

  function rect(x, yBottom, width, height, w = 1.05) {
    parts.push(
      `<rect x="${x}" y="${sy(yBottom + height)}" width="${width}" height="${height}" ` +
      `fill="none" stroke="#111" stroke-width="${w}" vector-effect="non-scaling-stroke"/>`
    );
  }

  function tx(x, y, s, sz = 8.5, align = "left") {
    const anchor = align === "center" ? "middle" : (align === "right" ? "end" : "start");
    parts.push(
      `<text x="${x}" y="${sy(y)}" text-anchor="${anchor}" ` +
      `font-family="Malgun Gothic, Apple SD Gothic Neo, Noto Sans KR, sans-serif" ` +
      `font-size="${ptToSvg(sz)}" fill="#111">${esc(s)}</text>`
    );
  }

  rect(L, B, fullW, T - B, 1.05);

  const titleBottom = T - 21;
  ln(L, titleBottom, R, titleBottom, 0.8);
  tx(L + 6, T - 8.5, "NO.", 8);
  ln(L + 5, T - 13, L + 49, T - 13, 0.45);
  tx((L + R) / 2, T - 9.5, "거 래 명 세 서", 17, "center");

  const infoTop = titleBottom;
  const infoBottom = infoTop - 43;
  const leftInfoRight = L + 78;
  ln(L, infoBottom, R, infoBottom, 0.8);
  ln(leftInfoRight, infoTop, leftInfoRight, infoBottom, 0.8);

  const dtText = `${dt.year}   년   ${dt.month}   월   ${dt.day}   일`;
  tx(L + 7, infoTop - 10, dtText, 8.5);
  tx(L + 39, infoTop - 26, customer, 9.5, "center");
  ln(L + 6, infoTop - 29, L + 63, infoTop - 29, 0.45);
  tx(L + 66, infoTop - 27, "귀하", 8);
  tx(L + 5, infoBottom + 4, "아래와 같이 계산합니다.", 8.5);

  const sx = leftInfoRight;
  const label1 = sx + 30;
  const row1 = infoTop - 10;
  const row2 = infoTop - 21;
  const row3 = infoTop - 31;
  const supplyCol = sx + 9;

  ln(supplyCol, infoTop, supplyCol, infoBottom, 0.5);
  ln(label1, infoTop, label1, infoBottom, 0.5);

  // '공급자' 칸 내부에는 가로선을 긋지 않고, 오른쪽 정보 영역에만 가로선을 긋습니다.
  [row1, row2, row3].forEach((yy) => ln(supplyCol, yy, R, yy, 0.5));

  const supplierCenterY = (infoTop + infoBottom) / 2;
  const charGap = 8.3;
  ["공", "급", "자"].forEach((ch, idx) => {
    const y = supplierCenterY + (1 - idx) * charGap;
    tx(sx + 4.5, y - 2.5, ch, 8.2, "center");
  });

  const labx = supplyCol, valx = label1;
  tx((labx + valx) / 2, infoTop - 6.6, "등록번호", 7.5, "center");
  tx(valx + (R - valx) / 2, infoTop - 6.6, SUPPLIER.reg_no, 8.5, "center");

  tx((labx + valx) / 2, row1 - 7.2, "상호(법인명)", 7.5, "center");
  const companyRight = valx + 34;
  const ownerLabelRight = companyRight + 11;
  ln(companyRight, row1, companyRight, row2, 0.5);
  ln(ownerLabelRight, row1, ownerLabelRight, row2, 0.5);
  tx(valx + 17, row1 - 4.5, SUPPLIER.company1, 8, "center");
  tx(valx + 17, row1 - 8.8, SUPPLIER.company2, 8, "center");
  tx((companyRight + ownerLabelRight) / 2, row1 - 7.1, "성명", 7.5, "center");

  const ownerY = row1 - 7.1;
  tx(ownerLabelRight + 12.5, ownerY, SUPPLIER.owner, 8.5, "center");
  const sealCenterX = R - 8.0;
  tx(sealCenterX, ownerY, "(인)", 8.0, "center");

  if (state.stampDataUrl) {
    const sw = 15.0, sh = 15.0;
    const sealCenterY = ownerY + 2.4;
    const yBottom = sealCenterY - sh / 2;
    const topY = sy(yBottom + sh);
    parts.push(
      `<image href="${state.stampDataUrl}" x="${sealCenterX - sw / 2}" y="${topY}" ` +
      `width="${sw}" height="${sh}" preserveAspectRatio="xMidYMid meet"/>`
    );
  }

  tx((labx + valx) / 2, row2 - 7.0, "사업장주소", 7.5, "center");
  tx(valx + 2, row2 - 7.0, SUPPLIER.address, 7.1);
  tx((labx + valx) / 2, row3 - 7.0, "업 태", 7.5, "center");

  const typeRight = valx + 35;
  const itemLabelRight = typeRight + 10;
  ln(typeRight, row3, typeRight, infoBottom, 0.5);
  ln(itemLabelRight, row3, itemLabelRight, infoBottom, 0.5);
  tx(valx + 17.5, row3 - 7.0, SUPPLIER.business_type, 7.5, "center");
  tx((typeRight + itemLabelRight) / 2, row3 - 7.0, "종목", 7.5, "center");
  tx(itemLabelRight + (R - itemLabelRight) / 2, row3 - 4.5, SUPPLIER.business_item1, 6.8, "center");
  tx(itemLabelRight + (R - itemLabelRight) / 2, row3 - 8.6, SUPPLIER.business_item2, 6.8, "center");

  const totalTop = infoBottom;
  const totalBottom = totalTop - 13;
  ln(L, totalBottom, R, totalBottom, 0.9);
  const total = lines.reduce((s, r) => s + r.amount, 0);
  tx(L + 5, totalTop - 8, "(공급가액+세액)", 8);
  tx(L + 43, totalTop - 8, "금", 8.5);
  tx(R - 66, totalTop - 8, money(total), 9.5, "right");
  tx(R - 60, totalTop - 8, "원   ( ₩", 8);
  tx(R - 6, totalTop - 8, money(total) + "   )", 9, "right");

  const tableTop = totalBottom;
  const headerH = 10;
  const cols = [L, L + 46, L + 64, L + 78, L + 106, L + 145, R];
  cols.forEach((x) => ln(x, tableTop, x, B, 0.5));
  ln(L, tableTop - headerH, R, tableTop - headerH, 0.8);

  const headers = ["품  목  명", "규 격", "수 량", "단 가", "금 액", "비 고"];
  headers.forEach((h, i) => tx((cols[i] + cols[i + 1]) / 2, tableTop - 6.8, h, 8, "center"));

  const bodyTop = tableTop - headerH;
  const bodyBottom = B + 8;
  const available = bodyTop - bodyBottom;
  const targetRowH = 7;
  const fitRows = Math.max(1, Math.round(available / targetRowH));
  const displayRows = Math.max(10, lines.length, fitRows);
  const rowH = available / displayRows;

  for (let i = 0; i < displayRows; i++) {
    let y2 = bodyTop - (i + 1) * rowH;
    if (i === displayRows - 1) y2 = bodyBottom;
    ln(L, y2, R, y2, 0.38);

    if (i < lines.length) {
      const r = lines[i];
      const fs = r.name.length < 18 ? 7.5 : 6.4;
      const textY = y2 + rowH * 0.32;
      tx((cols[0] + cols[1]) / 2, textY, r.name, fs, "center");
      tx((cols[2] + cols[3]) / 2, textY, r.qty, 8, "center");
      tx(cols[4] - 3, textY, money(r.price), 8, "right");
      tx(cols[5] - 3, textY, money(r.amount), 8, "right");
      if (r.note) tx((cols[5] + cols[6]) / 2, textY, r.note, 7.3, "center");
    }
  }

  ln(L, bodyBottom, R, bodyBottom, 0.85);
  tx((cols[0] + cols[1]) / 2, B + 2.6, "계", 8, "center");
  tx(cols[5] - 3, B + 2.6, money(total), 8.5, "right");

  parts.push("</svg>");
  return parts.join("");
}


// ---------------- 미리보기 / 내보내기 ----------------
let lastPdfBlob = null;
let lastPdfUrl = null;

async function refreshPreview() {
  const errBox = document.getElementById("preview-error");
  const preview = document.getElementById("invoice-preview");
  errBox.classList.add("hidden");
  errBox.textContent = "";

  try {
    const { customer, dt, lines } = collectTradeData();

    // PDF 자체를 iframe에 넣지 않고 같은 좌표의 SVG를 그립니다.
    // 이 방식은 Galaxy/Android Chrome과 iPhone/Safari 모두에서 안정적으로 표시됩니다.
    preview.innerHTML = buildPreviewSvg(customer, dt, lines);
    preview.classList.remove("hidden");
  } catch (e) {
    preview.innerHTML = "";
    preview.classList.add("hidden");
    errBox.textContent =
      "거래 정보를 입력하면 여기에 미리보기가 표시됩니다.\n\n" +
      (e && e.message ? e.message : String(e));
    errBox.classList.remove("hidden");
  }
}

async function exportPdf() {
  let customer, dt, lines;
  try {
    ({ customer, dt, lines } = collectTradeData());
  } catch (e) {
    alert(e.message);
    return;
  }
  const doc = buildPdfDoc(customer, dt, lines);
  const blob = doc.output("blob");
  const filename = `${dt.year}${String(dt.month).padStart(2, "0")}${String(dt.day).padStart(2, "0")} ${customer} 거래명세서.pdf`;

  if (navigator.share && navigator.canShare) {
    const file = new File([blob], filename, { type: "application/pdf" });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return; // 사용자가 공유 취소
        // 공유 실패 시 다운로드로 대체
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function initPreviewTab() {
  document.getElementById("btn-refresh-preview").addEventListener("click", refreshPreview);
  document.getElementById("btn-export-pdf").addEventListener("click", exportPdf);
}

// ---------------- 초기화 ----------------
async function loadFontBase64() {
  const res = await fetch(`assets/fonts/${FONT_FILE}`);
  const buf = await res.arrayBuffer();
  return arrayBufferToBase64(buf);
}

async function init() {
  initTabs();
  initTradeTab();
  initPriceTab();
  initPreviewTab();

  const [items, stampDataUrl, fontBase64] = await Promise.all([
    loadItems(),
    loadStampDataUrl(),
    loadFontBase64(),
  ]);
  state.items = items;
  state.stampDataUrl = stampDataUrl;
  state.fontBase64 = fontBase64;

  refreshPriceList();
  updateAllRowCombos();
  if (localStorage.getItem(LS_STAMP)) {
    document.getElementById("stamp-status").textContent = "사용자 지정 도장 사용 중";
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js?v=2").catch(() => {});
  }
}

init();

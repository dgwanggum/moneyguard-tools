/* 2026년 귀속 연말정산 막판 절세 시뮬레이터
 * 계산 근거
 *  - 연금계좌 세액공제: 소득세법 제59조의3 (연금저축 600만원, 연금저축+IRP·DC 900만원,
 *    총급여 5,500만원 이하 15% / 초과 12%, 지방소득세 포함 16.5% / 13.2%)
 *  - 신용카드 등 소득공제: 조세특례제한법 제126조의2 (총급여 25% 초과분,
 *    신용카드 15% · 체크카드/현금영수증 30% · 전통시장/대중교통 40% · 문화체육 30%,
 *    기본한도 300만/250만원 + 2026년 사용분부터 자녀 등 1명 350만/275만, 2명 이상 400만/300만,
 *    추가한도 300만/200만원)
 *  - 월세액 세액공제: 조세특례제한법 제95조의2 (총급여 8,000만원 이하,
 *    17% / 15%, 연 1,000만원 한도)
 * 기준일: 2026-12-04. 국세청 안내와 법령 원문을 확인해 반영했습니다.
 */
(function (global) {
  "use strict";

  var PENSION_SAVINGS_LIMIT = 6000000;   // 연금저축 단독 한도
  var PENSION_TOTAL_LIMIT = 9000000;     // 연금저축 + IRP·DC 합산 한도
  var RENT_LIMIT = 10000000;             // 월세액 연 한도
  var RENT_INCOME_LIMIT = 80000000;      // 월세 공제 총급여 상한

  function num(v) {
    var n = Number(String(v == null ? 0 : v).replace(/[^\d.-]/g, ""));
    return isFinite(n) && n > 0 ? n : 0;
  }

  /* 연금계좌 세액공제 */
  function pensionCredit(gross, savings, irp, hasOtherIncome) {
    var lowRate = gross <= 55000000 && !hasOtherIncome;
    var rate = lowRate ? 0.165 : 0.132;
    var savingsEligible = Math.min(num(savings), PENSION_SAVINGS_LIMIT);
    var irpEligible = Math.min(num(irp), Math.max(0, PENSION_TOTAL_LIMIT - savingsEligible));
    var eligible = savingsEligible + irpEligible;
    var credit = Math.round(eligible * rate);
    var remaining = Math.max(0, PENSION_TOTAL_LIMIT - eligible);
    return {
      rate: rate,
      rateLabel: lowRate ? "16.5%" : "13.2%",
      savingsEligible: savingsEligible,
      irpEligible: irpEligible,
      eligible: eligible,
      credit: credit,
      remaining: remaining,
      creditIfFull: Math.round(remaining * rate)
    };
  }

  /* 신용카드 등 사용금액 소득공제 */
  function cardDeduction(gross, input) {
    var g = num(gross);
    var credit = num(input.credit);
    var debit = num(input.debit);
    var market = num(input.market);
    var transit = num(input.transit);
    var kids = Number(input.kids || 0);
    var over70 = g > 70000000;
    var culture = over70 ? 0 : num(input.culture);

    var threshold = Math.round(g * 0.25);
    var baseLimit = over70
      ? (kids >= 2 ? 3000000 : kids === 1 ? 2750000 : 2500000)
      : (kids >= 2 ? 4000000 : kids === 1 ? 3500000 : 3000000);
    var extraLimit = over70 ? 2000000 : 3000000;

    var iMarket = market * 0.4;
    var iTransit = transit * 0.4;
    var iCulture = culture * 0.3;
    var iDebit = debit * 0.3;
    var iCredit = credit * 0.15;

    // 최저사용금액(총급여 25%)에 해당하는 금액은 공제하지 않는다.
    var minus;
    if (threshold <= credit) {
      minus = threshold * 0.15;
    } else if (threshold <= credit + debit + culture) {
      minus = credit * 0.15 + (threshold - credit) * 0.30;
    } else {
      minus = credit * 0.15 + (debit + culture) * 0.30 +
        Math.max(0, threshold - credit - debit - culture) * 0.40;
    }

    var raw = iMarket + iTransit + iCulture + iDebit + iCredit - minus;
    if (raw < 0) raw = 0;

    var base = Math.min(raw, baseLimit);
    var overflow = Math.max(0, raw - baseLimit);
    var extraPool = iMarket + iTransit + iCulture;
    var extra = Math.min(overflow, extraPool, extraLimit);

    var totalSpend = credit + debit + market + transit + culture;
    return {
      threshold: threshold,
      baseLimit: baseLimit,
      extraLimit: extraLimit,
      totalSpend: totalSpend,
      overThreshold: Math.max(0, totalSpend - threshold),
      raw: Math.round(raw),
      base: Math.round(base),
      extra: Math.round(extra),
      deduction: Math.round(base + extra),
      remainingBase: Math.max(0, Math.round(baseLimit - base)),
      cultureApplied: culture
    };
  }

  /* 월세액 세액공제 */
  function rentCredit(gross, annualRent, hasOtherIncome) {
    var g = num(gross);
    var rent = Math.min(num(annualRent), RENT_LIMIT);
    if (g <= 0 || g > RENT_INCOME_LIMIT) {
      return { eligible: false, rate: 0, rateLabel: "—", base: 0, credit: 0 };
    }
    var lowRate = g <= 55000000 && !hasOtherIncome;
    var rate = lowRate ? 0.17 : 0.15;
    return {
      eligible: true,
      rate: rate,
      rateLabel: lowRate ? "17%" : "15%",
      base: rent,
      credit: Math.round(rent * rate)
    };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { pensionCredit: pensionCredit, cardDeduction: cardDeduction, rentCredit: rentCredit };
  }
  global.MGCalc = { pensionCredit: pensionCredit, cardDeduction: cardDeduction, rentCredit: rentCredit };

  /* ---------- 화면 ---------- */
  if (typeof document === "undefined") return;

  var $ = function (sel) { return document.querySelector(sel); };
  var wonFmt = new Intl.NumberFormat("ko-KR");

  function won(n) {
    if (!n) return "0";
    return wonFmt.format(Math.round(n));
  }
  function comma(n) {
    return n ? wonFmt.format(Math.round(n)) : "";
  }
  function setBig(el, value, empty) {
    if (empty) {
      el.classList.add("zero");
      el.innerHTML = '—';
      return;
    }
    el.classList.remove("zero");
    el.innerHTML = won(value) + '<span class="cur">원</span>';
  }
  function setText(sel, text) {
    var el = $(sel);
    if (el) el.textContent = text;
  }

  function readAll() {
    return {
      gross: num($("#gross").value),
      hasOther: $("#otherIncome").checked,
      savings: num($("#pensionSavings").value),
      irp: num($("#pensionIrp").value),
      credit: num($("#cardCredit").value),
      debit: num($("#cardDebit").value),
      market: num($("#cardMarket").value),
      transit: num($("#cardTransit").value),
      culture: $("#cardCulture").disabled ? 0 : num($("#cardCulture").value),
      kids: Number($("#kids").value || 0),
      rentMonthly: num($("#rentMonthly").value),
      rentMonths: Number($("#rentMonths").value || 12)
    };
  }

  function compute() {
    var d = readAll();
    var gross = d.gross;

    /* 연금계좌 */
    var p = pensionCredit(gross, d.savings, d.irp, d.hasOther);
    setBig($("#pensionCredit"), p.credit, gross === 0 || p.eligible === 0);
    setText("#pensionRate", gross === 0 ? "—" : p.rateLabel + (p.rate === 0.165 ? " (국세 15% + 지방세)" : " (국세 12% + 지방세)"));
    setText("#pensionEligible", won(p.eligible) + "원");
    setText("#pensionRemaining", won(p.remaining) + "원");
    setText("#pensionMore", gross === 0 ? "—" : (p.remaining > 0 ? "+" + won(p.creditIfFull) + "원" : "한도 소진"));
    $("#pensionBar").style.width = Math.min(100, (p.eligible / PENSION_TOTAL_LIMIT) * 100) + "%";
    setText("#pensionBarCap", Math.round((p.eligible / PENSION_TOTAL_LIMIT) * 1000) / 10 + "%");

    var savingsOver = d.savings > PENSION_SAVINGS_LIMIT;
    var overNote = $("#savingsOverNote");
    if (savingsOver) {
      overNote.hidden = false;
      setText("#savingsOverAmount", won(d.savings - PENSION_SAVINGS_LIMIT) + "원");
    } else {
      overNote.hidden = true;
    }

    /* 카드 */
    var c = cardDeduction(gross, d);
    setBig($("#cardDeduction"), c.deduction, gross === 0 || c.totalSpend === 0);
    setText("#cardThreshold", gross === 0 ? "—" : won(c.threshold) + "원");
    setText("#cardOver", gross === 0 ? "—" : won(c.overThreshold) + "원");
    setText("#cardBaseLimit", gross === 0 ? "—" : won(
      (gross > 70000000
        ? (d.kids >= 2 ? 3000000 : d.kids === 1 ? 2750000 : 2500000)
        : (d.kids >= 2 ? 4000000 : d.kids === 1 ? 3500000 : 3000000))
    ) + "원");
    setText("#cardLimitLabel", d.kids >= 2 ? "자녀 등 2명 이상" : d.kids === 1 ? "자녀 등 1명" : "자녀 등 없음");
    setText("#cardRemaining", gross === 0 ? "—" : won(c.remainingBase) + "원");
    $("#cardBar").style.width = Math.min(100, c.baseLimit ? (c.base / c.baseLimit) * 100 : 0) + "%";

    var tip = $("#cardTip");
    if (gross === 0 || c.totalSpend === 0) {
      tip.hidden = true;
    } else if (c.overThreshold === 0) {
      tip.hidden = false;
      tip.className = "note warn";
      tip.innerHTML = "총급여의 25%(" + won(c.threshold) + "원)를 넘지 못해 공제는 0원입니다. " +
        "문턱까지 " + won(c.threshold - c.totalSpend) + "원 남았습니다. " +
        "이 구간은 신용카드 사용분부터 채워지는 구조라, 체크카드만으로는 공제가 시작되지 않습니다.";
    } else if (c.remainingBase > 0) {
      tip.hidden = false;
      tip.className = "note ok";
      tip.innerHTML = "이미 문턱을 넘었고 기본 한도가 " + won(c.remainingBase) + "원 남았습니다. " +
        "남은 12월 지출은 체크카드·현금영수증(30%)이 신용카드(15%)보다 두 배 유리합니다.";
    } else {
      tip.hidden = false;
      tip.className = "note warn";
      tip.innerHTML = "기본 한도를 모두 채웠습니다. 추가로 쓴다면 전통시장·대중교통 등 추가 한도" +
        (gross <= 70000000 ? "(최대 300만원)" : "(최대 200만원)") + "만 남아 있습니다.";
    }

    var cultureField = $("#cardCultureWrap");
    if (gross > 70000000) {
      cultureField.style.opacity = ".45";
      $("#cardCulture").disabled = true;
      $("#cardCulture").value = "";
      setText("#cultureHint", "총급여 7,000만원 초과는 공제 대상이 아닙니다");
    } else {
      cultureField.style.opacity = "1";
      $("#cardCulture").disabled = false;
      setText("#cultureHint", "도서·공연·영화·체육시설 (총급여 7,000만원 이하)");
    }

    /* 월세 */
    var rentAnnual = d.rentMonthly * d.rentMonths;
    var r = rentCredit(gross, rentAnnual, d.hasOther);
    setBig($("#rentCredit"), r.credit, gross === 0 || !r.eligible || r.credit === 0);
    setText("#rentRate", gross === 0 ? "—" : r.eligible ? r.rateLabel : "대상 아님");
    setText("#rentBase", gross === 0 ? "—" : won(r.base) + "원");
    setText("#rentAnnual", gross === 0 ? "—" : won(rentAnnual) + "원");
    setText("#rentLimitHit", rentAnnual > RENT_LIMIT ? "연 1,000만원 한도 적용" : "한도 이내");

    var rentNote = $("#rentNote");
    if (gross > RENT_INCOME_LIMIT) {
      rentNote.hidden = false;
      rentNote.className = "note warn";
      rentNote.innerHTML = "총급여가 8,000만원을 넘어 월세 세액공제 대상이 아닙니다.";
    } else {
      rentNote.hidden = true;
    }

    /* 요약 */
    var creditTotal = p.credit + r.credit;
    setBig($("#sumCredit"), creditTotal, creditTotal === 0);
    setBig($("#sumCard"), c.deduction, c.deduction === 0);
    setText("#sumHint", gross === 0
      ? "총급여를 입력하면 계산됩니다."
      : "세액공제 " + won(creditTotal) + "원 + 카드 소득공제 " + won(c.deduction) + "원");
  }

  function bindMoney(id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener("input", function () {
      var v = num(el.value);
      el.value = comma(v);
      compute();
    });
    el.addEventListener("focus", function () { el.select(); });
  }

  function fillExample() {
    $("#gross").value = comma(50000000);
    $("#pensionSavings").value = comma(3000000);
    $("#pensionIrp").value = "";
    $("#cardCredit").value = comma(15000000);
    $("#cardDebit").value = comma(6000000);
    $("#cardMarket").value = comma(1200000);
    $("#cardTransit").value = comma(600000);
    $("#cardCulture").value = "";
    $("#kids").value = "0";
    $("#rentMonthly").value = comma(600000);
    $("#rentMonths").value = "12";
    compute();
    document.getElementById("resultArea").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetAll() {
    ["#gross", "#pensionSavings", "#pensionIrp", "#cardCredit", "#cardDebit",
      "#cardMarket", "#cardTransit", "#cardCulture", "#rentMonthly"].forEach(function (id) {
      var el = $(id);
      if (el) el.value = "";
    });
    $("#kids").value = "0";
    $("#rentMonths").value = "12";
    $("#otherIncome").checked = false;
    compute();
  }

  /* 체크리스트 저장 */
  var STORAGE_KEY = "mg2026-checklist-v1";

  function initChecklist() {
    var boxes = Array.prototype.slice.call(document.querySelectorAll("#checklist input[type=checkbox]"));
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch (e) { saved = {}; }
    boxes.forEach(function (box) {
      if (saved[box.id]) box.checked = true;
      box.addEventListener("change", function () {
        saved[box.id] = box.checked;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch (e) {}
        updateChecklistCount(boxes);
      });
    });
    updateChecklistCount(boxes);
    var resetBtn = $("#resetChecklist");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        boxes.forEach(function (b) { b.checked = false; });
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
        updateChecklistCount(boxes);
      });
    }
  }

  function updateChecklistCount(boxes) {
    var done = boxes.filter(function (b) { return b.checked; }).length;
    setText("#checkCount", done + " / " + boxes.length);
    var bar = $("#checkBar");
    if (bar) bar.style.width = (boxes.length ? (done / boxes.length) * 100 : 0) + "%";
  }

  document.addEventListener("DOMContentLoaded", function () {
    ["#gross", "#pensionSavings", "#pensionIrp", "#cardCredit", "#cardDebit",
      "#cardMarket", "#cardTransit", "#cardCulture", "#rentMonthly"].forEach(bindMoney);
    ["#kids", "#rentMonths", "#otherIncome"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("change", compute);
    });
    var ex = $("#exampleBtn");
    if (ex) ex.addEventListener("click", fillExample);
    var rs = $("#resetBtn");
    if (rs) rs.addEventListener("click", resetAll);
    initChecklist();
    compute();
  });
})(typeof window !== "undefined" ? window : globalThis);

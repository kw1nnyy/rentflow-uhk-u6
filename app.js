/**
 * RentFlow – Kompletní webový prototyp (BPMN 2.0 & DMN Decision_TriazBonity)
 * Uložení stavu v localStorage, role (Makléř, Zájemce, Právník), OCR brána,
 * DMN triáž (FIRST), paralelní větve (Gateway_ParallelSplit / Join),
 * 48h časovač (BoundaryEvent_Timer48h) a tabletový předávací e-protokol s HTML5 canvasem.
 */

const STORAGE_KEY = 'rentflow_prototype_state_v3';

// Definice rolí v procesu
const ROLES = [
  { id: 'broker', label: 'Realitní makléř' },
  { id: 'tenant', label: 'Zájemce o pronájem' },
  { id: 'legal', label: 'Právní specialista' },
];

// Definice 7 hlavních kroků BPMN procesu
const BPMN_STEPS = [
  {
    id: 'CRM_IMPORT',
    bpmnId: 'Task_ImportCRM',
    label: 'Poptávka (CRM)',
    ownerRole: 'broker',
  },
  {
    id: 'VIEWING',
    bpmnId: 'Task_Prohlidka',
    label: 'Prohlídka',
    ownerRole: 'broker',
  },
  {
    id: 'OCR_PORTAL',
    bpmnId: 'Task_OdeslatOdkaz',
    label: 'Portál dokladů (OCR)',
    ownerRole: 'tenant',
  },
  {
    id: 'DMN_TRIAGE',
    bpmnId: 'Task_TriazDMN',
    label: 'DMN Triáž',
    ownerRole: 'tenant',
  },
  {
    id: 'LEGAL_REVIEW',
    bpmnId: 'Task_PosouditVyjimku',
    label: 'Schválení / Výjimka',
    ownerRole: 'legal',
  },
  {
    id: 'PARALLEL_PHASE',
    bpmnId: 'Gateway_ParallelSplit',
    label: 'Paralelní fáze (Smlouva+Platba & Příprava předání)',
    ownerRole: 'both',
  },
  {
    id: 'HANDOVER',
    bpmnId: 'Task_PredatByt',
    label: 'Předání bytu',
    ownerRole: 'broker',
  },
];

// Definice pravidel DMN tabulky Decision_TriazBonity (hitPolicy: FIRST)
const DMN_RULES_DEFINITION = [
  {
    ruleId: 'Rule_1',
    isir: 'true',
    ratio: 'jakýkoliv',
    employment: 'jakýkoliv',
    risk: 'Vysoké riziko',
    outcome: 'Automatické zamítnutí (konec procesu)',
  },
  {
    ruleId: 'Rule_2',
    isir: 'false',
    ratio: '< 2.0',
    employment: 'jakýkoliv',
    risk: 'Vysoké riziko',
    outcome: 'Automatické zamítnutí (konec procesu)',
  },
  {
    ruleId: 'Rule_3',
    isir: 'false',
    ratio: '>= 2.5',
    employment: 'HPP, OSVČ > 1 rok',
    risk: 'Nízké riziko',
    outcome: 'Automatické schválení (přeskočí právníka)',
  },
  {
    ruleId: 'Rule_4',
    isir: 'false',
    ratio: '>= 2.0 a < 2.5',
    employment: 'jakýkoliv',
    risk: 'Střední riziko',
    outcome: 'Eskalace na právníka',
  },
  {
    ruleId: 'Rule_5',
    isir: 'false',
    ratio: '>= 2.5',
    employment: 'Zkušební doba, Student, DPP/DPČ',
    risk: 'Střední riziko',
    outcome: 'Eskalace na právníka',
  },
];

// Výchozí stav aplikace
function getInitialState() {
  return {
    activeRole: 'broker', // 'broker' | 'tenant' | 'legal'
    currentStepIndex: 0, // 0..6
    processStatus: 'IDLE', // 'IDLE' | 'ACTIVE' | 'CANCELLED' | 'REJECTED' | 'EXPIRED' | 'COMPLETED'
    apartmentStatus: 'Volný', // 'Volný' | 'Rezervován' | 'Byt předán'
    rentalCase: null,
    viewing: {
      date: getTomorrowDateISO(),
      time: '16:30',
      location: 'Jankovcova 1037/49, Praha 7 – Holešovice',
      note: '',
      scheduled: false,
      outcome: null, // 'INTERESTED' | 'NO_INTEREST' | null
    },
    portalToken: null,
    documents: {
      idCardFileName: 'obcansky_prukaz_jan_novak.pdf',
      incomeProofFileName: 'potvrzeni_o_prijmu_2026.pdf',
      ocrConfidence: 92, // 0 - 100 %
      ocrChecked: false,
      ocrPassed: false,
      ocrError: null,
      netIncomeCzk: 52000,
      employmentType: 'HPP', // 'HPP' | 'OSVČ > 1 rok' | 'Zkušební doba' | 'Student' | 'DPP/DPČ'
      hasIsirExecution: false,
      submitted: false,
    },
    dmnResult: null,
    legalReview: {
      reviewed: false,
      decision: null, // 'APPROVED_WITH_DEPOSIT' | 'REJECTED_BY_OWNER'
      proposedDepositCzk: 40000,
      legalNote: 'Schváleno s výjimkou majitele – navýšení vratné kauce na 2násobek měsíčního nájmu.',
      reviewedAt: null,
    },
    parallelPhase: {
      contractNumber: null,
      variableSymbol: null,
      spaydString: null,
      bankAccountIban: 'CZ6508000000192000145399',
      contractSignedAndPaid: false,
      paidAt: null,
      psd2TransactionId: null,
      handoverConceptReady: false,
      plannedHandoverDate: getFutureDateISO(3),
      plannedHandoverTime: '10:00',
      handoverPrepNote: 'Byt uklizen, revize plynového kotle doložena, připraveny 3 sady klíčů.',
      conceptReadyAt: null,
    },
    handoverProtocol: {
      completed: false,
      electricityKwh: '14285.4',
      waterColdM3: '312.8',
      waterHotM3: '148.2',
      keysCount: 3,
      conditionNote: 'Byt předán v čistém a nepoškozeném stavu, spotřebiče funkční.',
      tenantSignatureDataUrl: null,
      landlordSignatureDataUrl: null,
      completedAt: null,
    },
    auditLog: [
      {
        timestamp: formatTimestamp(new Date()),
        role: 'Systém',
        bpmnNode: 'StartEvent_Init',
        message: 'Aplikace inicializována. Byt je ve stavu Volný, čeká se na import poptávky z portálu.',
      },
    ],
  };
}

let state = loadState();

// --- SPRÁVA LOCALSTORAGE ---

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getInitialState();
    return JSON.parse(raw);
  } catch (err) {
    console.error('Chyba při načítání stavu z localStorage:', err);
    return getInitialState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Chyba při ukládání stavu do localStorage:', err);
  }
}

function resetDemo() {
  localStorage.removeItem(STORAGE_KEY);
  state = getInitialState();
  saveState();
  renderAll();
}

function addAuditEntry(role, bpmnNode, message) {
  state.auditLog.unshift({
    timestamp: formatTimestamp(new Date()),
    role,
    bpmnNode,
    message,
  });
}

// --- POMOCNÉ FORMÁTOVACÍ FUNKCE ---

function getTomorrowDateISO() {
  return getFutureDateISO(1);
}

function getFutureDateISO(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().split('T')[0];
}

function formatTimestamp(date) {
  return date.toLocaleTimeString('cs-CZ', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('cs-CZ', {
    style: 'currency',
    currency: 'CZK',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Deterministický SVG generátor QR matice pro SPAYD platbu (funguje 100 % offline)
 */
function generateSpaydQrSvg(spaydText) {
  const size = 25;
  let hash = 2166136261;
  for (let i = 0; i < spaydText.length; i++) {
    hash ^= spaydText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinderCell = (r, c, fr, fc) => {
    const dr = r - fr;
    const dc = c - fc;
    if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return null;
    if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
    if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
    return false;
  };

  let rects = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Tři poziční čtverce QR kódu
      const f1 = isFinderCell(r, c, 0, 0);
      const f2 = isFinderCell(r, c, 0, size - 7);
      const f3 = isFinderCell(r, c, size - 7, 0);
      let dark = false;

      if (f1 !== null) dark = f1;
      else if (f2 !== null) dark = f2;
      else if (f3 !== null) dark = f3;
      else if (
        (r <= 7 && c <= 7) ||
        (r <= 7 && c >= size - 8) ||
        (r >= size - 8 && c <= 7)
      ) {
        dark = false; // tichá zóna kolem pozičních čtverců
      } else {
        const seed = (hash ^ (r * 73856093) ^ (c * 19349663)) >>> 0;
        dark = (seed % 11) < 5;
      }

      if (dark) {
        rects += `<rect x="${c}" y="${r}" width="1" height="1" fill="#0f172a" />`;
      }
    }
  }

  return `
    <svg viewBox="-2 -2 ${size + 4} ${size + 4}" class="w-36 h-36 bg-white rounded-lg border border-slate-200 p-2 shadow-xs" role="img" aria-label="SPAYD QR kód pro úhradu první platby a kauce">
      <rect x="-2" y="-2" width="${size + 4}" height="${size + 4}" fill="#ffffff" />
      ${rects}
    </svg>
  `;
}

// --- LOGIKA KROKŮ PROCESU (BPMN & DMN) ---

function switchRole(roleId) {
  state.activeRole = roleId;
  saveState();
  renderAll();
}

/**
 * Krok 1: Import nové poptávky z realitního portálu (Task_ImportCRM)
 */
function simulateCrmImport() {
  const caseNumber = `RF-2026-${Math.floor(100 + Math.random() * 900)}`;

  state.rentalCase = {
    id: caseNumber,
    source: 'Sreality.cz API Webhook',
    createdAt: new Date().toLocaleString('cs-CZ'),
    property: {
      title: 'Byt 2+kk, 54 m² s balkonem',
      address: 'Jankovcova 1037/49, Praha 7 – Holešovice',
      disposition: '2+kk',
      rentCzk: 20000,
      depositCzk: 20000,
      utilitiesCzk: 3500,
    },
    applicant: {
      fullName: 'Ing. Jan Novák',
      email: 'jan.novak@email.cz',
      phone: '+420 777 452 819',
      declaredNetIncomeCzk: 52000,
      note: 'Hledám dlouhodobý pronájem od 1. dne následujícího měsíce, bez domácích mazlíčků.',
    },
  };

  state.processStatus = 'ACTIVE';
  state.apartmentStatus = 'Rezervován';
  state.currentStepIndex = 1; // Přechod na Prohlídka
  state.viewing = {
    date: getTomorrowDateISO(),
    time: '16:30',
    location: state.rentalCase.property.address,
    note: '',
    scheduled: false,
    outcome: null,
  };
  state.portalToken = null;
  state.documents = getInitialState().documents;
  state.dmnResult = null;
  state.legalReview = getInitialState().legalReview;
  state.parallelPhase = getInitialState().parallelPhase;
  state.handoverProtocol = getInitialState().handoverProtocol;

  addAuditEntry(
    'Systém / CRM',
    'Task_ImportCRM',
    `Importována poptávka ${caseNumber}: Byt 2+kk (nájem 20 000 Kč, kauce 20 000 Kč) – zájemce ${state.rentalCase.applicant.fullName}.`
  );

  saveState();
  renderAll();
}

/**
 * Krok 2a: Naplánování prohlídky (Task_Prohlidka)
 */
function handleScheduleViewing(event) {
  event.preventDefault();
  if (!state.rentalCase) return;

  const formData = new FormData(event.target);
  state.viewing.date = formData.get('viewingDate');
  state.viewing.time = formData.get('viewingTime');
  state.viewing.location = formData.get('viewingLocation');
  state.viewing.note = formData.get('viewingNote');
  state.viewing.scheduled = true;

  addAuditEntry(
    'Realitní makléř',
    'Task_Prohlidka',
    `Naplánována prohlídka na ${state.viewing.date} v ${state.viewing.time} (${state.viewing.location}).`
  );

  saveState();
  renderAll();
}

/**
 * Krok 2b: Výsledek prohlídky (Gateway_Zajem)
 */
function handleViewingOutcome(isInterested) {
  if (!state.rentalCase) return;

  if (isInterested) {
    state.viewing.outcome = 'INTERESTED';
    state.currentStepIndex = 2; // Přechod na Portál dokladů (OCR)
    state.portalToken = `RF-OCR-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    addAuditEntry(
      'Realitní makléř',
      'Gateway_Zajem (Ano) → Task_OdeslatOdkaz',
      `Zájemce potvrdil zájem o pronájem. Vygenerován odkaz do klientského portálu (token: ${state.portalToken}).`
    );
  } else {
    state.viewing.outcome = 'NO_INTEREST';
    state.processStatus = 'CANCELLED';
    state.apartmentStatus = 'Volný';

    addAuditEntry(
      'Realitní makléř',
      'Gateway_Zajem (Ne) → EndEvent_Storno',
      `Zájemce nemá o pronájem zájem. Případ ${state.rentalCase.id} ukončen ve stavu Storno, byt vrácen do stavu Volný.`
    );
  }

  saveState();
  renderAll();
}

/**
 * Krok 3a: Kontrola OCR čitelnosti dokumentů (>= 85 %)
 */
function runOcrVerification() {
  if (!state.rentalCase) return;

  const confidence = Number(state.documents.ocrConfidence);
  state.documents.ocrChecked = true;

  if (confidence < 85) {
    state.documents.ocrPassed = false;
    state.documents.ocrError = `Soubory byly systémem odmítnuty: OCR spolehlivost čtení je pouze ${confidence} % (požadováno alespoň 85 %). Nahrajte čitelnější sken dokladů nebo zvyšte kvalitu skenu.`;

    addAuditEntry(
      'Zájemce o pronájem',
      'Task_OdeslatOdkaz (OCR Chyba)',
      `OCR kontrola odmítla dokumenty (${state.documents.idCardFileName}, ${state.documents.incomeProofFileName}) – spolehlivost ${confidence} % je pod limitem 85 %.`
    );
  } else {
    state.documents.ocrPassed = true;
    state.documents.ocrError = null;

    addAuditEntry(
      'Zájemce o pronájem',
      'Task_OdeslatOdkaz (OCR OK)',
      `Dokumenty ověřeny OCR kontrolou se spolehlivostí ${confidence} % (>= 85 %). Odemčen formulář bonity.`
    );
  }

  saveState();
  renderAll();
}

/**
 * Krok 4: Vyhodnocení DMN tabulky Decision_TriazBonity (hitPolicy: FIRST)
 */
function evaluateDmnTriazBonity({ hasIsirExecution, netIncomeCzk, rentCzk, employmentType }) {
  const rawRatio = netIncomeCzk / rentCzk;
  const ratioDisplay = rawRatio.toFixed(2);

  if (hasIsirExecution === true) {
    return {
      ruleId: 'Rule_1',
      conditionText: 'exekuce == true',
      riskLevel: 'Vysoké riziko',
      actionText: 'Automatické zamítnutí (konec procesu)',
      decision: 'AUTO_REJECT',
      inputs: { hasIsirExecution, netIncomeCzk, rentCzk, rawRatio, ratioDisplay, employmentType },
      evaluatedAt: new Date().toLocaleString('cs-CZ'),
    };
  }

  if (hasIsirExecution === false && rawRatio < 2.0) {
    return {
      ruleId: 'Rule_2',
      conditionText: 'exekuce == false && (příjem / nájem) < 2.0',
      riskLevel: 'Vysoké riziko',
      actionText: 'Automatické zamítnutí (konec procesu)',
      decision: 'AUTO_REJECT',
      inputs: { hasIsirExecution, netIncomeCzk, rentCzk, rawRatio, ratioDisplay, employmentType },
      evaluatedAt: new Date().toLocaleString('cs-CZ'),
    };
  }

  if (
    hasIsirExecution === false &&
    rawRatio >= 2.5 &&
    ['HPP', 'OSVČ > 1 rok'].includes(employmentType)
  ) {
    return {
      ruleId: 'Rule_3',
      conditionText: 'exekuce == false && (příjem / nájem) >= 2.5 && typ in ["HPP", "OSVČ > 1 rok"]',
      riskLevel: 'Nízké riziko',
      actionText: 'Automatické schválení (přeskočí právníka)',
      decision: 'AUTO_APPROVE',
      inputs: { hasIsirExecution, netIncomeCzk, rentCzk, rawRatio, ratioDisplay, employmentType },
      evaluatedAt: new Date().toLocaleString('cs-CZ'),
    };
  }

  if (hasIsirExecution === false && rawRatio >= 2.0 && rawRatio < 2.5) {
    return {
      ruleId: 'Rule_4',
      conditionText: 'exekuce == false && (příjem / nájem) >= 2.0 && < 2.5',
      riskLevel: 'Střední riziko',
      actionText: 'Eskalace na právního specialistu',
      decision: 'ESCALATE_LEGAL',
      inputs: { hasIsirExecution, netIncomeCzk, rentCzk, rawRatio, ratioDisplay, employmentType },
      evaluatedAt: new Date().toLocaleString('cs-CZ'),
    };
  }

  if (
    hasIsirExecution === false &&
    rawRatio >= 2.5 &&
    ['Zkušební doba', 'Student', 'DPP/DPČ'].includes(employmentType)
  ) {
    return {
      ruleId: 'Rule_5',
      conditionText: 'exekuce == false && (příjem / nájem) >= 2.5 && typ in ["Zkušební doba", "Student", "DPP/DPČ"]',
      riskLevel: 'Střední riziko',
      actionText: 'Eskalace na právního specialistu',
      decision: 'ESCALATE_LEGAL',
      inputs: { hasIsirExecution, netIncomeCzk, rentCzk, rawRatio, ratioDisplay, employmentType },
      evaluatedAt: new Date().toLocaleString('cs-CZ'),
    };
  }

  return {
    ruleId: 'Rule_4',
    conditionText: 'Výchozí eskalace',
    riskLevel: 'Střední riziko',
    actionText: 'Eskalace na právního specialistu',
    decision: 'ESCALATE_LEGAL',
    inputs: { hasIsirExecution, netIncomeCzk, rentCzk, rawRatio, ratioDisplay, employmentType },
    evaluatedAt: new Date().toLocaleString('cs-CZ'),
  };
}

/**
 * Inicializace paralelních větví po schválení kandidáta (Gateway_ParallelSplit)
 */
function initializeParallelPhase() {
  const { rentCzk, depositCzk, utilitiesCzk } = state.rentalCase.property;
  const totalFirstPayment = rentCzk + depositCzk + utilitiesCzk;
  const uniqueVs = `2026${Math.floor(100000 + Math.random() * 900000)}`;
  const contractNo = `NS-${uniqueVs}`;
  const spayd = `SPD*1.0*ACC:${state.parallelPhase.bankAccountIban}*AM:${totalFirstPayment.toFixed(2)}*CC:CZK*X-VS:${uniqueVs}*MSG:RENTFLOW ${state.rentalCase.id}`;

  state.parallelPhase = {
    ...getInitialState().parallelPhase,
    contractNumber: contractNo,
    variableSymbol: uniqueVs,
    spaydString: spayd,
  };
  state.currentStepIndex = 5; // Krok 6: Paralelní fáze
  state.processStatus = 'ACTIVE';
}

/**
 * Krok 3b + 4: Odeslání údajů z portálu a spuštění DMN Triáže
 */
function handleSubmitBonitaForm(event) {
  event.preventDefault();
  if (!state.rentalCase || !state.documents.ocrPassed) return;

  const formData = new FormData(event.target);
  const netIncomeCzk = Number(formData.get('netIncomeCzk'));
  const employmentType = formData.get('employmentType');
  const hasIsirExecution = formData.get('hasIsirExecution') === 'on';

  state.documents.netIncomeCzk = netIncomeCzk;
  state.documents.employmentType = employmentType;
  state.documents.hasIsirExecution = hasIsirExecution;
  state.documents.submitted = true;
  state.rentalCase.applicant.declaredNetIncomeCzk = netIncomeCzk;

  const rentCzk = state.rentalCase.property.rentCzk;
  const result = evaluateDmnTriazBonity({
    hasIsirExecution,
    netIncomeCzk,
    rentCzk,
    employmentType,
  });

  state.dmnResult = result;

  if (result.decision === 'AUTO_REJECT') {
    state.currentStepIndex = 3;
    state.processStatus = 'REJECTED';
    state.apartmentStatus = 'Volný';

    addAuditEntry(
      'DMN Engine',
      `Task_TriazDMN (${result.ruleId}) → EndEvent_Zamitnuto`,
      `Vyhodnoceno ${result.riskLevel} (${result.conditionText}, poměr ${result.inputs.ratioDisplay}x). Žádost zamítnuta, byt uvolněn.`
    );
  } else if (result.decision === 'AUTO_APPROVE') {
    initializeParallelPhase();

    addAuditEntry(
      'DMN Engine',
      `Task_TriazDMN (${result.ruleId}) → Gateway_ParallelSplit`,
      `Vyhodnoceno ${result.riskLevel} (${result.inputs.ratioDisplay}x, ${employmentType}). Právník přeskočen, spuštěny 2 paralelní větve (VS: ${state.parallelPhase.variableSymbol}).`
    );
  } else if (result.decision === 'ESCALATE_LEGAL') {
    state.currentStepIndex = 4;
    state.processStatus = 'ACTIVE';

    addAuditEntry(
      'DMN Engine',
      `Task_TriazDMN (${result.ruleId}) → Task_PosouditVyjimku`,
      `Vyhodnoceno ${result.riskLevel} (${result.conditionText}, poměr ${result.inputs.ratioDisplay}x). Případ eskalován na právního specialistu.`
    );
  }

  saveState();
  renderAll();
}

/**
 * Krok 5: Rozhodnutí právního specialisty se souhlasem majitele (Task_PosouditVyjimku)
 */
function handleLegalDecision(approved) {
  if (!state.rentalCase || !state.dmnResult || state.currentStepIndex !== 4) return;

  const depositInput = document.getElementById('legal-new-deposit');
  const noteInput = document.getElementById('legal-note');
  const proposedDepositCzk = depositInput ? Number(depositInput.value) : 40000;
  const legalNote = noteInput ? noteInput.value.trim() : '';

  state.legalReview.reviewed = true;
  state.legalReview.proposedDepositCzk = proposedDepositCzk;
  state.legalReview.legalNote = legalNote;
  state.legalReview.reviewedAt = new Date().toLocaleString('cs-CZ');

  if (approved) {
    state.legalReview.decision = 'APPROVED_WITH_DEPOSIT';
    state.rentalCase.property.depositCzk = proposedDepositCzk;
    initializeParallelPhase();

    addAuditEntry(
      'Právní specialista',
      'Task_PosouditVyjimku (Schváleno) → Gateway_ParallelSplit',
      `Výjimka schválena majitelem (kauce ${formatCurrency(proposedDepositCzk)}). Spuštěny paralelní větve (VS: ${state.parallelPhase.variableSymbol}).`
    );
  } else {
    state.legalReview.decision = 'REJECTED_BY_OWNER';
    state.processStatus = 'REJECTED';
    state.apartmentStatus = 'Volný';

    addAuditEntry(
      'Právní specialista',
      'Task_PosouditVyjimku (Zamítnuto) → EndEvent_Zamitnuto',
      `Majitel nemovitosti zamítl udělení výjimky (${state.dmnResult.ruleId}). Proces ukončen, byt vrácen do stavu Volný.`
    );
  }

  saveState();
  renderAll();
}

/**
 * Krok 6 – Větev IS (Zájemce): Podpis e-smlouvy a spárování platby přes PSD2 API
 */
function handleSignAndPayPsd2() {
  if (!state.rentalCase || state.currentStepIndex !== 5 || state.processStatus !== 'ACTIVE') return;
  if (state.parallelPhase.contractSignedAndPaid) return;

  const txId = `PSD2-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
  state.parallelPhase.contractSignedAndPaid = true;
  state.parallelPhase.paidAt = new Date().toLocaleString('cs-CZ');
  state.parallelPhase.psd2TransactionId = txId;

  const { rentCzk, depositCzk, utilitiesCzk } = state.rentalCase.property;
  const totalAmount = rentCzk + depositCzk + utilitiesCzk;

  addAuditEntry(
    'Zájemce / IS',
    'Větev IS: E-smlouva + PSD2 platba',
    `E-smlouva ${state.parallelPhase.contractNumber} podepsána a platba ${formatCurrency(totalAmount)} (VS: ${state.parallelPhase.variableSymbol}) spárována přes PSD2 API (${txId}).`
  );

  saveState();
  renderAll();
}

/**
 * Krok 6 – BoundaryEvent_Timer48h: Simulace vypršení 48h lhůty na podpis a úhradu
 */
function handleSimulateTimer48hExpired() {
  if (!state.rentalCase || state.currentStepIndex !== 5 || state.processStatus !== 'ACTIVE') return;

  state.processStatus = 'EXPIRED';
  state.apartmentStatus = 'Volný';

  addAuditEntry(
    'Systém / Timer',
    'BoundaryEvent_Timer48h → EndEvent_RezervaceZrusena',
    `Vypršela 48h lhůta pro podpis e-smlouvy a úhradu VS ${state.parallelPhase.variableSymbol}. Rezervace zrušena a byt vrácen do stavu Volný.`
  );

  saveState();
  renderAll();
}

/**
 * Krok 6 – Větev Makléř: Naplánování předání a příprava konceptu e-protokolu
 */
function handlePrepareHandoverConcept(event) {
  event.preventDefault();
  if (!state.rentalCase || state.currentStepIndex !== 5 || state.processStatus !== 'ACTIVE') return;

  const formData = new FormData(event.target);
  state.parallelPhase.plannedHandoverDate = formData.get('plannedHandoverDate');
  state.parallelPhase.plannedHandoverTime = formData.get('plannedHandoverTime');
  state.parallelPhase.handoverPrepNote = formData.get('handoverPrepNote');
  state.parallelPhase.handoverConceptReady = true;
  state.parallelPhase.conceptReadyAt = new Date().toLocaleString('cs-CZ');

  addAuditEntry(
    'Realitní makléř',
    'Větev Makléř: Koncept e-protokolu',
    `Předání naplánováno na ${state.parallelPhase.plannedHandoverDate} v ${state.parallelPhase.plannedHandoverTime}. Koncept e-protokolu označen jako připravený.`
  );

  saveState();
  renderAll();
}

/**
 * Krok 6 -> 7: Synchronizace Gateway_ParallelJoin -> Otevření tabletového protokolu
 */
function handleOpenTabletProtocol() {
  if (
    !state.rentalCase ||
    state.currentStepIndex !== 5 ||
    !state.parallelPhase.contractSignedAndPaid ||
    !state.parallelPhase.handoverConceptReady
  ) {
    return;
  }

  state.currentStepIndex = 6; // Krok 7: Předání bytu (Task_PredatByt)

  addAuditEntry(
    'Realitní makléř',
    'Gateway_ParallelJoin → Task_PredatByt',
    'Obě paralelní větve dokončeny (platba PSD2 spárována I koncept e-protokolu připraven). Otevřen tabletový předávací e-protokol.'
  );

  saveState();
  renderAll();
}

/**
 * Krok 7: Dokončení předání bytu (Task_PredatByt -> EndEvent_BytPredan)
 */
function handleCompleteHandover(event) {
  event.preventDefault();
  if (!state.rentalCase || state.currentStepIndex !== 6 || state.processStatus !== 'ACTIVE') return;

  const tenantCanvas = document.getElementById('canvas-tenant-sig');
  const landlordCanvas = document.getElementById('canvas-landlord-sig');

  if (!tenantCanvas || !landlordCanvas) return;

  if (tenantCanvas.dataset.signed !== 'true' || landlordCanvas.dataset.signed !== 'true') {
    const errEl = document.getElementById('handover-sig-error');
    if (errEl) {
      errEl.classList.remove('hidden');
    }
    return;
  }

  const formData = new FormData(event.target);
  state.handoverProtocol = {
    completed: true,
    electricityKwh: formData.get('electricityKwh'),
    waterColdM3: formData.get('waterColdM3'),
    waterHotM3: formData.get('waterHotM3'),
    keysCount: Number(formData.get('keysCount')),
    conditionNote: formData.get('conditionNote'),
    tenantSignatureDataUrl: tenantCanvas.toDataURL('image/png'),
    landlordSignatureDataUrl: landlordCanvas.toDataURL('image/png'),
    completedAt: new Date().toLocaleString('cs-CZ'),
  };

  state.processStatus = 'COMPLETED';
  state.apartmentStatus = 'Byt předán';

  addAuditEntry(
    'Realitní makléř',
    'Task_PredatByt → EndEvent_BytPredan',
    `Předání bytu ${state.rentalCase.id} dokončeno (Elektřina: ${state.handoverProtocol.electricityKwh} kWh, Voda SV/TUV: ${state.handoverProtocol.waterColdM3}/${state.handoverProtocol.waterHotM3} m³, Klíče: ${state.handoverProtocol.keysCount} ks). Proces uzavřen ve stavu Byt předán.`
  );

  saveState();
  renderAll();
}

// --- SDÍLENÁ KOMPONENTA: VIZUALIZACE DMN TABULKY ---

function renderDmnTableCard(dmnResult) {
  if (!dmnResult) return '';

  const riskBadgeClass =
    dmnResult.riskLevel === 'Nízké riziko'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : dmnResult.riskLevel === 'Střední riziko'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-rose-100 text-rose-800 border-rose-200';

  const rowsHtml = DMN_RULES_DEFINITION.map((rule) => {
    const isHit = rule.ruleId === dmnResult.ruleId;
    const rowClass = isHit
      ? 'bg-indigo-50/90 font-semibold text-slate-900 ring-1 ring-inset ring-indigo-300'
      : 'text-slate-600 hover:bg-slate-50';

    const rulePill = isHit
      ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600 text-white font-mono text-[11px]">
           ${rule.ruleId} &bull; HIT
         </span>`
      : `<span class="font-mono text-[11px] text-slate-500">${rule.ruleId}</span>`;

    return `
      <tr class="${rowClass}">
        <td class="px-3 py-2 whitespace-nowrap">${rulePill}</td>
        <td class="px-3 py-2 font-mono text-xs">${rule.isir}</td>
        <td class="px-3 py-2 font-mono text-xs">${rule.ratio}</td>
        <td class="px-3 py-2 text-xs">${rule.employment}</td>
        <td class="px-3 py-2 text-xs font-medium">${rule.risk}</td>
        <td class="px-3 py-2 text-xs">${rule.outcome}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div class="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono text-xs font-bold text-indigo-700">Decision_TriazBonity</span>
            <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-200 text-slate-700">hitPolicy="FIRST"</span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Vstupy: ISIR/exekuce = <strong>${dmnResult.inputs.hasIsirExecution ? 'Ano (true)' : 'Ne (false)'}</strong> &bull;
            Poměr příjem/nájem = <strong>${formatCurrency(dmnResult.inputs.netIncomeCzk)} / ${formatCurrency(dmnResult.inputs.rentCzk)} = ${dmnResult.inputs.ratioDisplay}x</strong> &bull;
            Poměr = <strong>${dmnResult.inputs.employmentType}</strong>
          </p>
        </div>
        <span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${riskBadgeClass} w-fit">
          ${dmnResult.ruleId}: ${dmnResult.riskLevel}
        </span>
      </div>

      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-left">
          <thead class="bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th class="px-3 py-2">Pravidlo</th>
              <th class="px-3 py-2">ISIR / Exekuce</th>
              <th class="px-3 py-2">Příjem / Nájem</th>
              <th class="px-3 py-2">Typ poměru</th>
              <th class="px-3 py-2">Riziko</th>
              <th class="px-3 py-2">Výstup procesu</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// --- RENDEROVÁNÍ HLAVIČKY A STEPPERU ---

function renderRoleSwitcher() {
  const container = document.getElementById('role-switcher');
  const currentStep = BPMN_STEPS[state.currentStepIndex];

  container.innerHTML = ROLES.map((role) => {
    const isActive = state.activeRole === role.id;

    let hasPendingAction = false;
    if (state.processStatus === 'ACTIVE' && currentStep && !isActive) {
      if (currentStep.ownerRole === role.id) {
        hasPendingAction = true;
      } else if (currentStep.id === 'PARALLEL_PHASE') {
        if (role.id === 'tenant' && !state.parallelPhase.contractSignedAndPaid) {
          hasPendingAction = true;
        }
        if (role.id === 'broker' && !state.parallelPhase.handoverConceptReady) {
          hasPendingAction = true;
        }
        if (
          role.id === 'broker' &&
          state.parallelPhase.contractSignedAndPaid &&
          state.parallelPhase.handoverConceptReady
        ) {
          hasPendingAction = true;
        }
      }
    }

    const baseClasses =
      'relative inline-flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition cursor-pointer';
    const stateClasses = isActive
      ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200 font-semibold'
      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60';

    const notificationDot = hasPendingAction
      ? `<span class="flex h-2 w-2 relative" title="Čeká na akci této role">
           <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
           <span class="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
         </span>`
      : '';

    return `
      <button
        type="button"
        data-role="${role.id}"
        class="${baseClasses} ${stateClasses}"
      >
        <span>${role.label}</span>
        ${notificationDot}
      </button>
    `;
  }).join('');

  container.querySelectorAll('button[data-role]').forEach((btn) => {
    btn.addEventListener('click', () => switchRole(btn.dataset.role));
  });
}

function renderStepper() {
  const stepperEl = document.getElementById('bpmn-stepper');
  const statusBadge = document.getElementById('process-status-badge');
  const aptBadge = document.getElementById('apartment-status-badge');

  // Stav bytu
  if (state.apartmentStatus === 'Byt předán') {
    aptBadge.className = 'text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
  } else if (state.apartmentStatus === 'Rezervován') {
    aptBadge.className = 'text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200';
  } else {
    aptBadge.className = 'text-xs font-mono font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200';
  }
  aptBadge.textContent = `Stav bytu: ${state.apartmentStatus}`;

  // Stav procesu
  if (state.processStatus === 'IDLE') {
    statusBadge.className = 'text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700';
    statusBadge.textContent = 'Čeká na import poptávky';
  } else if (state.processStatus === 'ACTIVE') {
    statusBadge.className = 'text-xs font-medium px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200';
    statusBadge.textContent = `Aktivní krok: ${BPMN_STEPS[state.currentStepIndex].label}`;
  } else if (state.processStatus === 'CANCELLED') {
    statusBadge.className = 'text-xs font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200';
    statusBadge.textContent = 'Storno – Bez zájmu';
  } else if (state.processStatus === 'REJECTED') {
    statusBadge.className = 'text-xs font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200';
    statusBadge.textContent = 'Zamítnuto – Konec procesu';
  } else if (state.processStatus === 'EXPIRED') {
    statusBadge.className = 'text-xs font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200';
    statusBadge.textContent = 'Rezervace zrušena – Vypršelo 48 h';
  } else if (state.processStatus === 'COMPLETED') {
    statusBadge.className = 'text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
    statusBadge.textContent = 'Byt předán – Proces dokončen';
  }

  const stepsHtml = BPMN_STEPS.map((step, index) => {
    const isTerminated =
      state.processStatus === 'CANCELLED' ||
      state.processStatus === 'REJECTED' ||
      state.processStatus === 'EXPIRED';

    const isSkippedLegal =
      step.id === 'LEGAL_REVIEW' &&
      state.dmnResult &&
      state.dmnResult.decision === 'AUTO_APPROVE' &&
      state.currentStepIndex > 4;

    const isCompleted =
      state.processStatus !== 'IDLE' &&
      !isSkippedLegal &&
      (index < state.currentStepIndex || state.processStatus === 'COMPLETED');
    const isCurrent =
      state.processStatus === 'ACTIVE' && index === state.currentStepIndex;
    const isTerminatedNode = isTerminated && index === state.currentStepIndex;

    let circleClasses = 'bg-slate-100 text-slate-500 border-slate-300';
    let labelClasses = 'text-slate-500';
    let cardClasses = 'border-slate-200 bg-slate-50/60';
    let iconHtml = `<span class="font-mono text-xs font-semibold">${index + 1}</span>`;
    let subTag = '';

    if (isSkippedLegal) {
      circleClasses = 'bg-slate-200 text-slate-500 border-slate-300';
      labelClasses = 'text-slate-400 line-through';
      cardClasses = 'border-slate-200 bg-slate-50 opacity-75';
      iconHtml = `<span class="font-mono text-[10px]">—</span>`;
      subTag = `<span class="block text-[10px] text-emerald-700 font-medium mt-0.5">Přeskočeno (Rule_3)</span>`;
    } else if (isCompleted) {
      circleClasses = 'bg-emerald-600 text-white border-emerald-600';
      labelClasses = 'text-emerald-900 font-medium';
      cardClasses = 'border-emerald-200 bg-emerald-50/40';
      iconHtml = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>`;
    } else if (isCurrent) {
      circleClasses = 'bg-indigo-600 text-white border-indigo-600 ring-4 ring-indigo-100';
      labelClasses = 'text-indigo-900 font-semibold';
      cardClasses = 'border-indigo-400 bg-indigo-50/70 shadow-sm';
    } else if (isTerminatedNode) {
      circleClasses = 'bg-rose-600 text-white border-rose-600';
      labelClasses = 'text-rose-900 font-semibold';
      cardClasses = 'border-rose-300 bg-rose-50/70';
      iconHtml = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;
    }

    const connector =
      index < BPMN_STEPS.length - 1
        ? `<div class="hidden lg:block w-4 h-0.5 flex-shrink-0 ${
            isCompleted || isSkippedLegal ? 'bg-emerald-400' : 'bg-slate-200'
          }"></div>`
        : '';

    return `
      <div class="flex items-center gap-1.5 flex-1 min-w-[140px]">
        <div class="w-full p-2.5 rounded-lg border ${cardClasses} transition">
          <div class="flex items-center gap-2 mb-1">
            <div class="w-6 h-6 rounded-full border flex items-center justify-center flex-shrink-0 ${circleClasses}">
              ${iconHtml}
            </div>
            <span class="text-[10px] font-mono text-slate-400 truncate">${step.bpmnId}</span>
          </div>
          <div class="text-xs leading-snug ${labelClasses}">
            ${step.label}
          </div>
          ${subTag}
        </div>
        ${connector}
      </div>
    `;
  }).join('');

  stepperEl.innerHTML = `<div class="flex items-stretch gap-1.5">${stepsHtml}</div>`;
}

// --- HLAVNÍ ROUTER POHLEDŮ ---

function renderMainWorkspace() {
  const mainEl = document.getElementById('app-content');

  if (state.activeRole === 'broker') {
    mainEl.innerHTML = renderBrokerView();
    attachBrokerListeners();
  } else if (state.activeRole === 'tenant') {
    mainEl.innerHTML = renderTenantView();
    attachTenantListeners();
  } else if (state.activeRole === 'legal') {
    mainEl.innerHTML = renderLegalView();
    attachLegalListeners();
  }
}

// --- SDÍLENÁ KARTA PŘÍPADU ---

function renderCaseSummaryCard() {
  if (!state.rentalCase) return '';
  const { id, source, property, applicant } = state.rentalCase;

  return `
    <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 mb-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">${id}</span>
            <span class="text-xs text-slate-500">Zdroj: ${source}</span>
          </div>
          <h2 class="text-lg font-bold text-slate-900 mt-1">${property.title}</h2>
          <p class="text-xs text-slate-500">${property.address}</p>
        </div>
        <div class="flex flex-wrap gap-3 text-sm">
          <div class="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">Měsíční nájem</div>
            <div class="font-bold text-slate-900">${formatCurrency(property.rentCzk)}</div>
          </div>
          <div class="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">Vratná kauce</div>
            <div class="font-bold text-slate-900">${formatCurrency(property.depositCzk)}</div>
          </div>
          <div class="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">Zálohy na služby</div>
            <div class="font-bold text-slate-700">${formatCurrency(property.utilitiesCzk)}</div>
          </div>
        </div>
      </div>

      <div class="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div>
          <span class="text-slate-400 block">Zájemce</span>
          <span class="font-semibold text-slate-800 text-sm">${applicant.fullName}</span>
        </div>
        <div>
          <span class="text-slate-400 block">Kontakt</span>
          <span class="text-slate-700">${applicant.email} &bull; ${applicant.phone}</span>
        </div>
        <div>
          <span class="text-slate-400 block">Deklarovaný čistý příjem</span>
          <span class="font-semibold text-slate-800">${formatCurrency(applicant.declaredNetIncomeCzk)} / měs.</span>
        </div>
      </div>
    </div>
  `;
}

// --- POHLED 1: REALITNÍ MAKLÉŘ ---

function renderBrokerView() {
  if (!state.rentalCase || state.processStatus === 'IDLE') {
    return `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center max-w-2xl mx-auto">
        <div class="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4 border border-indigo-100">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
          </svg>
        </div>
        <h1 class="text-xl font-bold text-slate-900 mb-2">Pracovní plocha realitního makléře</h1>
        <p class="text-sm text-slate-600 mb-6">
          V systému zatím neevidujete žádný aktivní případ pronájmu. Spusťte proces simulací příchozí poptávky z realitního portálu přes CRM API (<code class="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">Task_ImportCRM</code>).
        </p>
        <button
          id="btn-simulate-crm"
          type="button"
          class="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-sm transition cursor-pointer"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Simulovat novou poptávku z portálu (API)
        </button>
      </div>
    `;
  }

  const currentStep = BPMN_STEPS[state.currentStepIndex];
  const caseSummaryCard = renderCaseSummaryCard();

  // Ukončené negativní stavy (Storno / Zamítnuto / Vypršení 48h časovače)
  if (
    state.processStatus === 'CANCELLED' ||
    state.processStatus === 'REJECTED' ||
    state.processStatus === 'EXPIRED'
  ) {
    let bpmnEndNode = 'EndEvent_Zamitnuto';
    let title = 'Žádost o pronájem byla zamítnuta';
    let desc = '';

    if (state.processStatus === 'CANCELLED') {
      bpmnEndNode = 'EndEvent_Storno';
      title = 'Případ ukončen bez uzavření smlouvy (Bez zájmu)';
      desc = 'Zájemce po prohlídce neprojevil zájem o pronájem. Byt je opět ve stavu Volný.';
    } else if (state.processStatus === 'EXPIRED') {
      bpmnEndNode = 'BoundaryEvent_Timer48h → EndEvent_RezervaceZrusena';
      title = 'Rezervace zrušena – vypršela lhůta 48 hodin';
      desc = 'Zájemce nepodepsal e-smlouvu ani neuhradil první platbu ve lhůtě 48 hodin. Rezervace byla zrušena a byt se vrátil do stavu Volný.';
    } else if (state.legalReview.decision === 'REJECTED_BY_OWNER') {
      title = 'Zamítnuto majitelem nemovitosti';
      desc = 'Majitel nemovitosti zamítl udělení výjimky při posouzení středního rizika. Byt je opět Volný.';
    } else {
      desc = `DMN triáž (${state.dmnResult?.ruleId}) vyhodnotila vysoké riziko a žádost automaticky zamítla.`;
    }

    return `
      ${caseSummaryCard}
      <div class="bg-rose-50 border border-rose-200 rounded-xl p-6 mb-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span class="inline-block text-xs font-mono font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded mb-1">
              ${bpmnEndNode}
            </span>
            <h3 class="text-base font-bold text-rose-900">${title}</h3>
            <p class="text-sm text-rose-800 mt-1">${desc}</p>
          </div>
          <button
            id="btn-simulate-crm"
            type="button"
            class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition cursor-pointer flex-shrink-0"
          >
            Simulovat novou poptávku z portálu (API)
          </button>
        </div>
      </div>
      ${state.dmnResult ? renderDmnTableCard(state.dmnResult) : ''}
    `;
  }

  // Krok 2: Prohlídka (Task_Prohlidka + Gateway_Zajem)
  if (currentStep.id === 'VIEWING') {
    const scheduledBanner = state.viewing.scheduled
      ? `<div class="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
           <span><strong>Termín prohlídky uložen:</strong> ${state.viewing.date} v ${state.viewing.time} (${state.viewing.location})</span>
           <span class="font-mono text-[11px] bg-emerald-100 px-2 py-0.5 rounded">Potvrzeno</span>
         </div>`
      : '';

    return `
      ${caseSummaryCard}
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <div class="mb-4">
            <span class="text-[11px] font-mono text-indigo-600 font-semibold">Task_Prohlidka</span>
            <h3 class="text-base font-bold text-slate-900">1. Naplánování prohlídky bytu</h3>
          </div>

          ${scheduledBanner}

          <form id="form-schedule-viewing" class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="viewingDate" class="block text-xs font-medium text-slate-700 mb-1">Datum prohlídky</label>
                <input
                  type="date"
                  id="viewingDate"
                  name="viewingDate"
                  value="${state.viewing.date}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label for="viewingTime" class="block text-xs font-medium text-slate-700 mb-1">Čas prohlídky</label>
                <input
                  type="time"
                  id="viewingTime"
                  name="viewingTime"
                  value="${state.viewing.time}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label for="viewingLocation" class="block text-xs font-medium text-slate-700 mb-1">Místo setkání</label>
              <input
                type="text"
                id="viewingLocation"
                name="viewingLocation"
                value="${state.viewing.location}"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label for="viewingNote" class="block text-xs font-medium text-slate-700 mb-1">Poznámka makléře (volitelné)</label>
              <textarea
                id="viewingNote"
                name="viewingNote"
                rows="2"
                placeholder="Např. Klíče vyzvednout na pobočce, zájemce přijde s partnerkou..."
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >${state.viewing.note || ''}</textarea>
            </div>

            <div class="pt-1">
              <button
                type="submit"
                class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
              >
                Uložit termín prohlídky
              </button>
            </div>
          </form>
        </div>

        <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between">
          <div>
            <span class="text-[11px] font-mono text-amber-600 font-semibold">Gateway_Zajem</span>
            <h3 class="text-base font-bold text-slate-900 mb-2">2. Výsledek prohlídky</h3>
            <p class="text-xs text-slate-600 leading-relaxed mb-4">
              Po absolvování prohlídky zaznamenejte rozhodnutí zájemce. Při kladném výsledku systém automaticky odešle odkaz do klientského portálu pro nahrání dokladů a OCR kontrolu.
            </p>
          </div>

          <div class="space-y-3 pt-4 border-t border-slate-100">
            <button
              id="btn-outcome-yes"
              type="button"
              class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition cursor-pointer"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Zájemce má zájem (Ano)
            </button>

            <button
              id="btn-outcome-no"
              type="button"
              class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-semibold text-xs transition cursor-pointer"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
              Bez zájmu (Storno)
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // Krok 6: Paralelní fáze (Gateway_ParallelSplit & Gateway_ParallelJoin)
  if (currentStep.id === 'PARALLEL_PHASE') {
    const pp = state.parallelPhase;
    const bothDone = pp.contractSignedAndPaid && pp.handoverConceptReady;

    return `
      ${caseSummaryCard}

      <!-- Přehled paralelního rozdělení Gateway_ParallelSplit -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        
        <!-- VĚTEV MAKLÉŘ (Aktivní formulář pro makléře) -->
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <div class="flex items-center justify-between mb-4">
            <div>
              <span class="text-[11px] font-mono text-indigo-600 font-semibold">Gateway_ParallelSplit &rarr; Větev Makléř</span>
              <h3 class="text-base font-bold text-slate-900">Naplánovat předání a připravit koncept e-protokolu</h3>
            </div>
            ${
              pp.handoverConceptReady
                ? `<span class="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">Koncept připraven</span>`
                : `<span class="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">Čeká na makléře</span>`
            }
          </div>

          <form id="form-prepare-handover" class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="plannedHandoverDate" class="block text-xs font-medium text-slate-700 mb-1">
                  Plánované datum předání bytu
                </label>
                <input
                  type="date"
                  id="plannedHandoverDate"
                  name="plannedHandoverDate"
                  value="${pp.plannedHandoverDate}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label for="plannedHandoverTime" class="block text-xs font-medium text-slate-700 mb-1">
                  Čas předání
                </label>
                <input
                  type="time"
                  id="plannedHandoverTime"
                  name="plannedHandoverTime"
                  value="${pp.plannedHandoverTime}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label for="handoverPrepNote" class="block text-xs font-medium text-slate-700 mb-1">
                Příprava bytu a poznámky do konceptu e-protokolu
              </label>
              <textarea
                id="handoverPrepNote"
                name="handoverPrepNote"
                rows="3"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >${pp.handoverPrepNote}</textarea>
            </div>

            <div class="pt-1 flex items-center justify-between gap-3">
              <span class="text-[11px] text-slate-500">
                ${pp.conceptReadyAt ? `Potvrzeno: ${pp.conceptReadyAt}` : 'Po uložení se označí Větev Makléř jako splněná.'}
              </span>
              <button
                type="submit"
                class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                Koncept připraven
              </button>
            </div>
          </form>
        </div>

        <!-- VĚTEV IS (Stav paralelní větve zájemce) + SYNCHRONIZAČNÍ BRÁNA -->
        <div class="lg:col-span-5 flex flex-col gap-6">
          
          <!-- Stav Větve IS -->
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div class="flex items-center justify-between mb-2">
              <span class="text-[11px] font-mono text-indigo-600 font-semibold">Větev IS (Zájemce &amp; PSD2)</span>
              ${
                pp.contractSignedAndPaid
                  ? `<span class="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Spárováno</span>`
                  : `<span class="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">Čeká na zájemce</span>`
              }
            </div>
            <p class="text-xs text-slate-600 mb-3">
              Smlouva <strong>${pp.contractNumber}</strong> &bull; VS: <code class="font-mono bg-slate-100 px-1 rounded">${pp.variableSymbol}</code>
            </p>
            ${
              pp.contractSignedAndPaid
                ? `<div class="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                     E-smlouva podepsána a platba spárována (${pp.paidAt}, ID: <span class="font-mono">${pp.psd2TransactionId}</span>).
                   </div>`
                : `<button
                     type="button"
                     onclick="switchRole('tenant')"
                     class="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold transition cursor-pointer"
                   >
                     Přepnout na Zájemce (podepsat &amp; zaplatit) &rarr;
                   </button>`
            }
          </div>

          <!-- Synchronizační brána Gateway_ParallelJoin -->
          <div class="bg-white rounded-xl border-2 ${bothDone ? 'border-emerald-400 bg-emerald-50/30' : 'border-slate-200'} shadow-sm p-5 flex-1 flex flex-col justify-between">
            <div>
              <span class="text-[11px] font-mono text-slate-500 font-semibold">Gateway_ParallelJoin</span>
              <h3 class="text-sm font-bold text-slate-900 mt-0.5 mb-3">Synchronizace před předáním bytu</h3>
              
              <ul class="space-y-2 text-xs mb-4">
                <li class="flex items-center gap-2 ${pp.contractSignedAndPaid ? 'text-emerald-800 font-medium' : 'text-slate-500'}">
                  <span class="w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${pp.contractSignedAndPaid ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}">
                    ${pp.contractSignedAndPaid ? '&#10003;' : '1'}
                  </span>
                  <span>Větev IS: E-smlouva podepsána a platba spárována</span>
                </li>
                <li class="flex items-center gap-2 ${pp.handoverConceptReady ? 'text-emerald-800 font-medium' : 'text-slate-500'}">
                  <span class="w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${pp.handoverConceptReady ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}">
                    ${pp.handoverConceptReady ? '&#10003;' : '2'}
                  </span>
                  <span>Větev Makléř: Koncept e-protokolu připraven</span>
                </li>
              </ul>
            </div>

            <button
              id="btn-open-tablet-protocol"
              type="button"
              ${bothDone ? '' : 'disabled'}
              class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-semibold text-xs shadow-sm transition ${
                bothDone
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 18h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
              Otevřít tabletový předávací protokol
            </button>
          </div>

        </div>
      </div>
    `;
  }

  // Krok 7: Tabletový předávací protokol (Task_PredatByt) nebo Dokončeno (COMPLETED)
  if (currentStep.id === 'HANDOVER' || state.processStatus === 'COMPLETED') {
    const hp = state.handoverProtocol;
    const pp = state.parallelPhase;

    if (hp.completed || state.processStatus === 'COMPLETED') {
      return `
        ${caseSummaryCard}
        <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-6 mb-6">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <span class="inline-block text-xs font-mono font-semibold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded mb-1">
                EndEvent_BytPredan &bull; Stav: Byt předán
              </span>
              <h3 class="text-lg font-bold text-emerald-950">Předání bytu úspěšně dokončeno</h3>
              <p class="text-xs text-emerald-800 mt-1">
                Předávací e-protokol byl podepsán oběma stranami dne <strong>${hp.completedAt}</strong> a uložen do CRM archivu.
              </p>
            </div>
            <button
              id="btn-simulate-crm"
              type="button"
              class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs shadow-sm transition cursor-pointer flex-shrink-0"
            >
              Spustit další případ (API)
            </button>
          </div>
        </div>

        <!-- Archivovaný podepsaný e-protokol -->
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h4 class="text-sm font-bold text-slate-900 pb-3 mb-4 border-b border-slate-100">
            Archivovaný předávací e-protokol (${pp.contractNumber})
          </h4>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs mb-6">
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span class="text-slate-400 block">Elektřina (hlavní elektroměr)</span>
              <span class="font-mono font-bold text-slate-900 text-sm">${hp.electricityKwh} kWh</span>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span class="text-slate-400 block">Studená voda (SV)</span>
              <span class="font-mono font-bold text-slate-900 text-sm">${hp.waterColdM3} m³</span>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span class="text-slate-400 block">Teplá voda (TUV)</span>
              <span class="font-mono font-bold text-slate-900 text-sm">${hp.waterHotM3} m³</span>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span class="text-slate-400 block">Předané klíče</span>
              <span class="font-mono font-bold text-slate-900 text-sm">${hp.keysCount} sady</span>
            </div>
          </div>

          <p class="text-xs text-slate-600 mb-6">
            <strong>Poznámka ke stavu bytu:</strong> ${hp.conditionNote || 'Bez výhrad'}
          </p>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <span class="block text-xs font-semibold text-slate-700 mb-2">Podpis nájemce (${state.rentalCase.applicant.fullName})</span>
              <div class="border border-slate-200 rounded-lg bg-slate-50 p-2 flex items-center justify-center h-32">
                ${hp.tenantSignatureDataUrl ? `<img src="${hp.tenantSignatureDataUrl}" alt="Podpis nájemce" class="max-h-28" />` : '<span class="text-xs text-slate-400">Podpis uložen</span>'}
              </div>
            </div>
            <div>
              <span class="block text-xs font-semibold text-slate-700 mb-2">Podpis za pronajímatele (Realitní makléř)</span>
              <div class="border border-slate-200 rounded-lg bg-slate-50 p-2 flex items-center justify-center h-32">
                ${hp.landlordSignatureDataUrl ? `<img src="${hp.landlordSignatureDataUrl}" alt="Podpis pronajímatele" class="max-h-28" />` : '<span class="text-xs text-slate-400">Podpis uložen</span>'}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // Aktivní formulář tabletového předávacího e-protokolu
    return `
      ${caseSummaryCard}
      <div class="bg-white rounded-xl border-2 border-indigo-200 shadow-sm p-6 max-w-4xl mx-auto">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 mb-5 border-b border-slate-100">
          <div>
            <span class="text-xs font-mono text-indigo-600 font-semibold">Task_PredatByt &bull; Tabletový e-protokol</span>
            <h3 class="text-lg font-bold text-slate-900 mt-0.5">Předávací protokol k nájemní smlouvě ${pp.contractNumber}</h3>
          </div>
          <span class="text-xs font-mono px-2.5 py-1 rounded bg-slate-100 text-slate-700">
            Termín: ${pp.plannedHandoverDate} v ${pp.plannedHandoverTime}
          </span>
        </div>

        <form id="form-complete-handover" class="space-y-6">
          
          <!-- Stavy měřidel a klíče -->
          <div>
            <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">1. Odečty měřidel a předané klíče</h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label for="electricityKwh" class="block text-xs font-medium text-slate-700 mb-1">
                  Elektřina (kWh)
                </label>
                <input
                  type="number"
                  step="0.1"
                  id="electricityKwh"
                  name="electricityKwh"
                  value="${hp.electricityKwh}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label for="waterColdM3" class="block text-xs font-medium text-slate-700 mb-1">
                  Studená voda SV (m³)
                </label>
                <input
                  type="number"
                  step="0.01"
                  id="waterColdM3"
                  name="waterColdM3"
                  value="${hp.waterColdM3}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label for="waterHotM3" class="block text-xs font-medium text-slate-700 mb-1">
                  Teplá voda TUV (m³)
                </label>
                <input
                  type="number"
                  step="0.01"
                  id="waterHotM3"
                  name="waterHotM3"
                  value="${hp.waterHotM3}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label for="keysCount" class="block text-xs font-medium text-slate-700 mb-1">
                  Počet sad klíčů (ks)
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  id="keysCount"
                  name="keysCount"
                  value="${hp.keysCount}"
                  required
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div class="mt-4">
              <label for="conditionNote" class="block text-xs font-medium text-slate-700 mb-1">
                Stav bytu, vybavení a poznámky při předání
              </label>
              <input
                type="text"
                id="conditionNote"
                name="conditionNote"
                value="${hp.conditionNote}"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <!-- Dotykové podpisové plochy HTML5 <canvas> -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">
                2. Dotykový podpis na displeji tabletu (myší nebo prstem)
              </h4>
              <span class="text-[11px] text-slate-500">Podepište prosím obě pole níže</span>
            </div>

            <div id="handover-sig-error" class="hidden mb-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              Před dokončením předání musí být vyplněny oba podpisy (nájemce i zástupce pronajímatele).
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label class="text-xs font-semibold text-slate-700">
                    Nájemce: ${state.rentalCase.applicant.fullName}
                  </label>
                  <button
                    type="button"
                    data-clear-canvas="canvas-tenant-sig"
                    class="text-[11px] text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                  >
                    Vymazat podpis
                  </button>
                </div>
                <canvas
                  id="canvas-tenant-sig"
                  width="420"
                  height="150"
                  data-signed="false"
                  class="w-full h-36 bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl touch-none cursor-crosshair"
                ></canvas>
              </div>

              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label class="text-xs font-semibold text-slate-700">
                    Za pronajímatele: Realitní makléř
                  </label>
                  <button
                    type="button"
                    data-clear-canvas="canvas-landlord-sig"
                    class="text-[11px] text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                  >
                    Vymazat podpis
                  </button>
                </div>
                <canvas
                  id="canvas-landlord-sig"
                  width="420"
                  height="150"
                  data-signed="false"
                  class="w-full h-36 bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl touch-none cursor-crosshair"
                ></canvas>
              </div>
            </div>
          </div>

          <div class="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <span class="text-xs text-slate-500">
              Kliknutím se protokol uzamkne a byt přejde do stavu <strong>Byt předán</strong>.
            </span>
            <button
              type="submit"
              class="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition cursor-pointer"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Dokončit předání
            </button>
          </div>

        </form>
      </div>
    `;
  }

  // Pokud proces běží v krocích 3–4 (Portál OCR nebo Právník)
  const targetRole = currentStep.ownerRole;
  const targetRoleLabel = ROLES.find((r) => r.id === targetRole)?.label || 'Další role';

  return `
    ${caseSummaryCard}
    <div class="bg-indigo-50 border border-indigo-200 rounded-xl p-6 mb-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span class="inline-block text-xs font-mono font-semibold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded mb-1">
            ${currentStep.bpmnId}
          </span>
          <h3 class="text-base font-bold text-indigo-950">
            Aktuální stav: ${currentStep.label}
          </h3>
          <p class="text-xs text-indigo-800 mt-1">
            Případ nyní vyžaduje akci v roli <strong>${targetRoleLabel}</strong>.
          </p>
        </div>
        <button
          type="button"
          onclick="switchRole('${targetRole}')"
          class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition cursor-pointer flex-shrink-0"
        >
          Přepnout na roli: ${targetRoleLabel} &rarr;
        </button>
      </div>
    </div>
    ${state.dmnResult ? renderDmnTableCard(state.dmnResult) : ''}
  `;
}

function attachBrokerListeners() {
  const btnSimulate = document.getElementById('btn-simulate-crm');
  if (btnSimulate) btnSimulate.addEventListener('click', simulateCrmImport);

  const formViewing = document.getElementById('form-schedule-viewing');
  if (formViewing) formViewing.addEventListener('submit', handleScheduleViewing);

  const btnYes = document.getElementById('btn-outcome-yes');
  if (btnYes) btnYes.addEventListener('click', () => handleViewingOutcome(true));

  const btnNo = document.getElementById('btn-outcome-no');
  if (btnNo) btnNo.addEventListener('click', () => handleViewingOutcome(false));

  const formPrepHandover = document.getElementById('form-prepare-handover');
  if (formPrepHandover) formPrepHandover.addEventListener('submit', handlePrepareHandoverConcept);

  const btnOpenTablet = document.getElementById('btn-open-tablet-protocol');
  if (btnOpenTablet) btnOpenTablet.addEventListener('click', handleOpenTabletProtocol);

  const formCompleteHandover = document.getElementById('form-complete-handover');
  if (formCompleteHandover) {
    formCompleteHandover.addEventListener('submit', handleCompleteHandover);
    setupSignatureCanvas('canvas-tenant-sig');
    setupSignatureCanvas('canvas-landlord-sig');

    document.querySelectorAll('button[data-clear-canvas]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const canvas = document.getElementById(btn.dataset.clearCanvas);
        if (canvas) {
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          canvas.dataset.signed = 'false';
        }
      });
    });
  }
}

/**
 * Inicializace kreslení myší i dotykem na HTML5 <canvas> se správným přepočtem souřadnic
 */
function setupSignatureCanvas(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let drawing = false;

  const getCoords = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    drawing = true;
    const pos = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const draw = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const pos = getCoords(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    canvas.dataset.signed = 'true';
    const errEl = document.getElementById('handover-sig-error');
    if (errEl) errEl.classList.add('hidden');
  };

  const endDraw = () => {
    drawing = false;
  };

  canvas.addEventListener('mousedown', startDraw);
  canvas.addEventListener('mousemove', draw);
  canvas.addEventListener('mouseup', endDraw);
  canvas.addEventListener('mouseleave', endDraw);

  canvas.addEventListener('touchstart', startDraw, { passive: false });
  canvas.addEventListener('touchmove', draw, { passive: false });
  canvas.addEventListener('touchend', endDraw);
}

// --- POHLED 2: ZÁJEMCE O PRONÁJEM (PORTÁL OCR + DMN + VĚTEV IS SMLOUVA & QR) ---

function renderTenantView() {
  if (!state.rentalCase || state.currentStepIndex < 2) {
    return `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center max-w-xl mx-auto">
        <h2 class="text-lg font-bold text-slate-900 mb-2">Klientský portál zájemce o pronájem</h2>
        <p class="text-sm text-slate-600 mb-5">
          Portál pro nahrání dokladů se aktivuje poté, co realitní makléř založí poptávku a potvrdí váš zájem po prohlídce bytu.
        </p>
        <button
          type="button"
          onclick="switchRole('broker')"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
        >
          &larr; Přejít na obrazovku makléře
        </button>
      </div>
    `;
  }

  const { id, property, applicant } = state.rentalCase;
  const doc = state.documents;

  // Pokud vypršel 48h časovač v paralelní fázi
  if (state.processStatus === 'EXPIRED') {
    return `
      <div class="max-w-3xl mx-auto bg-rose-50 border border-rose-200 rounded-xl p-6">
        <span class="inline-block text-xs font-mono font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded mb-1">
          BoundaryEvent_Timer48h
        </span>
        <h2 class="text-lg font-bold text-rose-900">Platnost rezervace vypršela (48 hodin)</h2>
        <p class="text-sm text-rose-800 mt-1 mb-4">
          Nájemní smlouva nebyla podepsána a uhrazena ve stanovené lhůtě 48 hodin. Rezervace bytu ${property.title} byla zrušena.
        </p>
        <button
          type="button"
          onclick="switchRole('broker')"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
        >
          Přejít na obrazovku makléře &rarr;
        </button>
      </div>
    `;
  }

  // Krok 6 nebo 7: Paralelní fáze – Větev IS (E-smlouva + SPAYD QR + PSD2 platba + 48h časovač)
  if (state.currentStepIndex >= 5 && state.processStatus !== 'REJECTED') {
    const pp = state.parallelPhase;
    const totalFirstPayment = property.rentCzk + property.depositCzk + property.utilitiesCzk;
    const qrSvg = generateSpaydQrSvg(pp.spaydString);

    return `
      <div class="max-w-4xl mx-auto space-y-6">
        
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 mb-5 border-b border-slate-100">
            <div>
              <span class="text-xs font-mono text-indigo-600 font-semibold">
                Gateway_ParallelSplit &rarr; Větev IS (Klientský portál)
              </span>
              <h1 class="text-xl font-bold text-slate-900 mt-0.5">
                Nájemní smlouva a platba první splátky &amp; kauce
              </h1>
            </div>
            ${
              pp.contractSignedAndPaid
                ? `<span class="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">Podepsáno &amp; uhrazeno (PSD2)</span>`
                : `<span class="text-xs font-semibold px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">Rezervace aktivní (lhůta 48 h)</span>`
            }
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            <!-- Náhled vygenerované nájemní smlouvy -->
            <div class="lg:col-span-7 space-y-4">
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2.5">
                <div class="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span class="font-bold text-slate-900 text-sm">NÁJEMNÍ SMLOUVA č. ${pp.contractNumber}</span>
                  <span class="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-slate-200">eIDAS BankID</span>
                </div>
                <p class="text-slate-600">
                  <strong>Pronajímatel:</strong> RentFlow Property s.r.o. &bull; <strong>Nájemce:</strong> ${applicant.fullName}
                </p>
                <p class="text-slate-600">
                  <strong>Předmět nájmu:</strong> ${property.title}, ${property.address}
                </p>
                <div class="grid grid-cols-3 gap-2 pt-1">
                  <div class="p-2 rounded bg-white border border-slate-200">
                    <span class="text-slate-400 block text-[10px]">Měsíční nájem</span>
                    <strong class="text-slate-900">${formatCurrency(property.rentCzk)}</strong>
                  </div>
                  <div class="p-2 rounded bg-white border border-slate-200">
                    <span class="text-slate-400 block text-[10px]">Vratná kauce</span>
                    <strong class="text-slate-900">${formatCurrency(property.depositCzk)}</strong>
                  </div>
                  <div class="p-2 rounded bg-white border border-slate-200">
                    <span class="text-slate-400 block text-[10px]">Zálohy služby</span>
                    <strong class="text-slate-900">${formatCurrency(property.utilitiesCzk)}</strong>
                  </div>
                </div>
                ${
                  state.legalReview.decision === 'APPROVED_WITH_DEPOSIT'
                    ? `<p class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                         <strong>Zvláštní ujednání (výjimka majitele):</strong> ${state.legalReview.legalNote}
                       </p>`
                    : ''
                }
              </div>

              <!-- Akční tlačítka Větve IS -->
              ${
                pp.contractSignedAndPaid
                  ? `<div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
                       <div class="font-bold text-sm">E-smlouva byla podepsána a platba spárována!</div>
                       <p>
                         Transakce <code class="font-mono bg-white px-1.5 py-0.5 rounded border border-emerald-200">${pp.psd2TransactionId}</code> (${formatCurrency(totalFirstPayment)}, VS: <strong>${pp.variableSymbol}</strong>) potvrzena dne ${pp.paidAt}.
                       </p>
                       <div class="pt-1">
                         <button
                           type="button"
                           onclick="switchRole('broker')"
                           class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs transition cursor-pointer"
                         >
                           Přejít na obrazovku makléře (kontrola předání) &rarr;
                         </button>
                       </div>
                     </div>`
                  : `<div class="space-y-3 pt-1">
                       <button
                         id="btn-sign-pay-psd2"
                         type="button"
                         class="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition cursor-pointer"
                       >
                         <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                           <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                         </svg>
                         Podepsat e-smlouvu a uhradit (PSD2 API)
                       </button>

                       <button
                         id="btn-simulate-timer-48h"
                         type="button"
                         class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-sm transition cursor-pointer"
                       >
                         <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                           <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                         </svg>
                         Simulovat vypršení lhůty 48 h (BoundaryEvent_Timer48h)
                       </button>
                     </div>`
              }
            </div>

            <!-- Platební QR kód (SPAYD) a variabilní symbol -->
            <div class="lg:col-span-5 bg-slate-50 rounded-xl border border-slate-200 p-5 flex flex-col items-center text-center justify-between">
              <div class="w-full">
                <span class="text-[11px] font-mono font-semibold text-slate-500 uppercase">QR Platba (SPAYD 1.0)</span>
                <div class="mt-1 text-2xl font-bold text-slate-900">${formatCurrency(totalFirstPayment)}</div>
                <p class="text-[11px] text-slate-500">1. nájemné + zálohy + vratná kauce</p>
              </div>

              <div class="my-4">
                ${qrSvg}
              </div>

              <div class="w-full text-left text-xs space-y-1.5 bg-white p-3 rounded-lg border border-slate-200">
                <div class="flex justify-between">
                  <span class="text-slate-400">Variabilní symbol:</span>
                  <span class="font-mono font-bold text-indigo-700">${pp.variableSymbol}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-slate-400">Účet (IBAN):</span>
                  <span class="font-mono text-[11px] text-slate-700">${pp.bankAccountIban}</span>
                </div>
                <div class="pt-1 border-t border-slate-100">
                  <span class="text-[10px] font-mono text-slate-400 break-all block">${pp.spaydString}</span>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>
    `;
  }

  // Pokud již bylo odesláno a vyhodnoceno DMN (kroky 3–4)
  if (doc.submitted && state.dmnResult) {
    const res = state.dmnResult;
    let bannerHtml = '';

    if (res.decision === 'AUTO_REJECT') {
      bannerHtml = `
        <div class="bg-rose-50 border border-rose-200 rounded-xl p-6 mb-6">
          <span class="inline-block text-xs font-mono font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded mb-1">
            ${res.ruleId} &bull; ${res.riskLevel}
          </span>
          <h3 class="text-lg font-bold text-rose-900">Žádost o pronájem byla automaticky zamítnuta</h3>
          <p class="text-sm text-rose-800 mt-1">
            Na základě pravidla <strong>${res.ruleId}</strong> (<code class="font-mono text-xs bg-rose-100 px-1 rounded">${res.conditionText}</code>) systém vyhodnotil vysoké riziko bonity a proces ukončil.
          </p>
        </div>
      `;
    } else if (res.decision === 'ESCALATE_LEGAL') {
      bannerHtml = `
        <div class="bg-amber-50 border border-amber-200 rounded-xl p-6 mb-6">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <span class="inline-block text-xs font-mono font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded mb-1">
                ${res.ruleId} &bull; ${res.riskLevel}
              </span>
              <h3 class="text-lg font-bold text-amber-950">Žádost eskalována na právního specialistu</h3>
              <p class="text-sm text-amber-900 mt-1">
                Systém vyhodnotil <strong>${res.riskLevel}</strong> podle pravidla <strong>${res.ruleId}</strong>. Případ posuzuje právní oddělení ke schválení výjimky majitelem.
              </p>
            </div>
            <button
              type="button"
              onclick="switchRole('legal')"
              class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-sm transition cursor-pointer flex-shrink-0"
            >
              Přepnout na Právního specialistu &rarr;
            </button>
          </div>
        </div>
      `;
    }

    return `
      <div class="max-w-4xl mx-auto">
        ${bannerHtml}
        ${renderDmnTableCard(res)}
      </div>
    `;
  }

  // Krok 3: Formulář nahrání dokladů, OCR kontrola a údaje pro DMN
  const ocrConfidence = Number(doc.ocrConfidence);
  const confidenceBadgeColor =
    ocrConfidence >= 85
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : 'bg-rose-100 text-rose-800 border-rose-200';

  const ocrFeedbackHtml = doc.ocrChecked
    ? doc.ocrPassed
      ? `<div class="mt-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
           <svg class="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
             <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
           </svg>
           <div>
             <div class="font-bold">OCR kontrola čitelnosti úspěšná (${ocrConfidence} % &ge; 85 %)</div>
             <div class="mt-0.5">Doklad totožnosti i potvrzení příjmu byly přijaty. Nyní vyplňte údaje o bonitě níže.</div>
           </div>
         </div>`
      : `<div class="mt-4 p-3.5 rounded-lg bg-rose-50 border border-rose-300 text-xs text-rose-900 flex items-start gap-2.5">
           <svg class="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
             <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4c-.77-1.33-2.69-1.33-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z" />
           </svg>
           <div>
             <div class="font-bold">Chyba OCR kontroly – Soubory odmítnuty</div>
             <div class="mt-0.5">${doc.ocrError}</div>
           </div>
         </div>`
    : '';

  const formDisabledAttr = doc.ocrPassed ? '' : 'disabled';
  const formWrapperOpacity = doc.ocrPassed ? '' : 'opacity-60 pointer-events-none select-none';
  const employmentOptions = ['HPP', 'OSVČ > 1 rok', 'Zkušební doba', 'Student', 'DPP/DPČ'];
  const liveRatio = (Number(doc.netIncomeCzk) / property.rentCzk).toFixed(2);

  return `
    <div class="max-w-4xl mx-auto space-y-6">
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <span class="text-xs font-mono text-indigo-600 font-semibold">
              Task_OdeslatOdkaz &bull; Token: ${state.portalToken}
            </span>
            <h1 class="text-xl font-bold text-slate-900 mt-0.5">Klientský portál – Ověření bonity zájemce</h1>
          </div>
          <div class="text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
            <div><strong>${applicant.fullName}</strong> (${id})</div>
            <div>${property.title} &bull; Nájem: <strong>${formatCurrency(property.rentCzk)}</strong></div>
          </div>
        </div>

        <div class="pt-5">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-bold text-slate-900">1. Nahrání dokladů a OCR kontrola čitelnosti (limit &ge; 85 %)</h2>
            <span id="ocr-confidence-badge" class="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full border ${confidenceBadgeColor}">
              OCR spolehlivost: ${ocrConfidence} %
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div class="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
              <label for="file-id-card" class="block text-xs font-semibold text-slate-700 mb-1">
                Doklad totožnosti (OP / Pas)
              </label>
              <input
                type="file"
                id="file-id-card"
                accept=".pdf,.jpg,.jpeg,.png"
                class="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
              />
              <p class="text-[11px] font-mono text-slate-500 mt-1.5 truncate">
                Nahraný soubor: <span>${doc.idCardFileName}</span>
              </p>
            </div>

            <div class="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
              <label for="file-income-proof" class="block text-xs font-semibold text-slate-700 mb-1">
                Potvrzení o příjmu / Výpis z účtu
              </label>
              <input
                type="file"
                id="file-income-proof"
                accept=".pdf,.jpg,.jpeg,.png"
                class="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
              />
              <p class="text-[11px] font-mono text-slate-500 mt-1.5 truncate">
                Nahraný soubor: <span>${doc.incomeProofFileName}</span>
              </p>
            </div>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
              <label for="slider-ocr-confidence" class="text-xs font-semibold text-slate-700">
                Simulace kvality skenu (OCR spolehlivost 0–100 %):
              </label>
              <div class="flex items-center gap-1.5">
                <button type="button" data-ocr-preset="64" class="px-2 py-1 text-[11px] font-mono rounded bg-rose-100 hover:bg-rose-200 text-rose-800 cursor-pointer">
                  Rozmazaný (64 %)
                </button>
                <button type="button" data-ocr-preset="84" class="px-2 py-1 text-[11px] font-mono rounded bg-amber-100 hover:bg-amber-200 text-amber-800 cursor-pointer">
                  Hraniční (84 %)
                </button>
                <button type="button" data-ocr-preset="95" class="px-2 py-1 text-[11px] font-mono rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800 cursor-pointer">
                  Ostrý sken (95 %)
                </button>
              </div>
            </div>

            <div class="flex items-center gap-4">
              <input
                type="range"
                id="slider-ocr-confidence"
                min="0"
                max="100"
                value="${ocrConfidence}"
                class="w-full accent-indigo-600 cursor-pointer"
              />
              <span id="slider-ocr-value" class="font-mono text-sm font-bold text-slate-900 w-12 text-right">
                ${ocrConfidence}%
              </span>
            </div>

            <div class="mt-3 flex items-center justify-between">
              <span class="text-[11px] text-slate-500">
                Hranice akceptace dokumentů: <strong>&ge; 85 %</strong>
              </span>
              <button
                id="btn-run-ocr"
                type="button"
                class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
              >
                Ověřit čitelnost dokumentů (OCR)
              </button>
            </div>
          </div>

          ${ocrFeedbackHtml}
        </div>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 relative">
        <div class="flex items-center justify-between mb-4">
          <div>
            <span class="text-[11px] font-mono text-indigo-600 font-semibold">Task_TriazDMN</span>
            <h2 class="text-sm font-bold text-slate-900">
              2. Údaje o příjmu a registrech ISIR / SOLUS
            </h2>
          </div>
          ${
            doc.ocrPassed
              ? `<span class="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Odemčeno (OCR OK)</span>`
              : `<span class="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">Uzamčeno – nejprve ověřte OCR (&ge; 85 %)</span>`
          }
        </div>

        <form id="form-bonita-dmn" class="space-y-4 ${formWrapperOpacity}">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label for="netIncomeCzk" class="block text-xs font-medium text-slate-700 mb-1">
                Čistý měsíční příjem (Kč)
              </label>
              <input
                type="number"
                id="netIncomeCzk"
                name="netIncomeCzk"
                min="0"
                step="500"
                value="${doc.netIncomeCzk}"
                required
                ${formDisabledAttr}
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <p class="text-[11px] text-slate-500 mt-1">
                Nájem činí ${formatCurrency(property.rentCzk)} &rarr; poměr příjem/nájem: <strong id="live-ratio-preview" class="font-mono text-slate-800">${liveRatio}x</strong>
              </p>
            </div>

            <div>
              <label for="employmentType" class="block text-xs font-medium text-slate-700 mb-1">
                Typ pracovního / příjmového poměru
              </label>
              <select
                id="employmentType"
                name="employmentType"
                ${formDisabledAttr}
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                ${employmentOptions
                  .map(
                    (opt) =>
                      `<option value="${opt}" ${doc.employmentType === opt ? 'selected' : ''}>${opt}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
            <label class="inline-flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                id="hasIsirExecution"
                name="hasIsirExecution"
                ${doc.hasIsirExecution ? 'checked' : ''}
                ${formDisabledAttr}
                class="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <span class="text-xs font-semibold text-slate-800">
                Záznam v ISIR (insolvence) nebo aktivní exekuce
              </span>
            </label>
            <p class="text-[11px] text-slate-500 mt-1 pl-6">
              Simulace automatického lustrování v insolvenčním rejstříku ISIR a registru SOLUS.
            </p>
          </div>

          <div class="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <span class="text-xs text-slate-500">
              Po odeslání proběhne automatické vyhodnocení pravidel <strong>Rule_1–Rule_5</strong>.
            </span>
            <button
              type="submit"
              ${formDisabledAttr}
              class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-semibold text-sm shadow-sm transition cursor-pointer"
            >
              Odeslat podklady ke skóringu DMN
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function attachTenantListeners() {
  const idCardInput = document.getElementById('file-id-card');
  if (idCardInput) {
    idCardInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        state.documents.idCardFileName = e.target.files[0].name;
        state.documents.ocrChecked = false;
        state.documents.ocrPassed = false;
        saveState();
        renderAll();
      }
    });
  }

  const incomeFileInput = document.getElementById('file-income-proof');
  if (incomeFileInput) {
    incomeFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        state.documents.incomeProofFileName = e.target.files[0].name;
        state.documents.ocrChecked = false;
        state.documents.ocrPassed = false;
        saveState();
        renderAll();
      }
    });
  }

  const slider = document.getElementById('slider-ocr-confidence');
  if (slider) {
    slider.addEventListener('input', (e) => {
      const val = Number(e.target.value);
      state.documents.ocrConfidence = val;
      if (val < 85 && state.documents.ocrPassed) {
        state.documents.ocrPassed = false;
        state.documents.ocrChecked = false;
      }
      const valLabel = document.getElementById('slider-ocr-value');
      const badge = document.getElementById('ocr-confidence-badge');
      if (valLabel) valLabel.textContent = `${val}%`;
      if (badge) {
        badge.textContent = `OCR spolehlivost: ${val} %`;
        badge.className =
          val >= 85
            ? 'text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full border bg-emerald-100 text-emerald-800 border-emerald-200'
            : 'text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full border bg-rose-100 text-rose-800 border-rose-200';
      }
      saveState();
    });
  }

  document.querySelectorAll('button[data-ocr-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetVal = Number(btn.dataset.ocrPreset);
      state.documents.ocrConfidence = presetVal;
      state.documents.ocrChecked = false;
      state.documents.ocrPassed = false;
      saveState();
      renderAll();
    });
  });

  const btnRunOcr = document.getElementById('btn-run-ocr');
  if (btnRunOcr) btnRunOcr.addEventListener('click', runOcrVerification);

  const incomeInput = document.getElementById('netIncomeCzk');
  if (incomeInput && state.rentalCase) {
    incomeInput.addEventListener('input', (e) => {
      const income = Number(e.target.value) || 0;
      state.documents.netIncomeCzk = income;
      const ratio = (income / state.rentalCase.property.rentCzk).toFixed(2);
      const preview = document.getElementById('live-ratio-preview');
      if (preview) preview.textContent = `${ratio}x`;
      saveState();
    });
  }

  const empSelect = document.getElementById('employmentType');
  if (empSelect) {
    empSelect.addEventListener('change', (e) => {
      state.documents.employmentType = e.target.value;
      saveState();
    });
  }

  const isirCheck = document.getElementById('hasIsirExecution');
  if (isirCheck) {
    isirCheck.addEventListener('change', (e) => {
      state.documents.hasIsirExecution = e.target.checked;
      saveState();
    });
  }

  const bonitaForm = document.getElementById('form-bonita-dmn');
  if (bonitaForm) bonitaForm.addEventListener('submit', handleSubmitBonitaForm);

  const btnSignPay = document.getElementById('btn-sign-pay-psd2');
  if (btnSignPay) btnSignPay.addEventListener('click', handleSignAndPayPsd2);

  const btnTimer48h = document.getElementById('btn-simulate-timer-48h');
  if (btnTimer48h) btnTimer48h.addEventListener('click', handleSimulateTimer48hExpired);
}

// --- POHLED 3: PRÁVNÍ SPECIALISTA (FRONTA STŘEDNÍHO RIZIKA) ---

function renderLegalView() {
  const hasEscalatedCase =
    state.rentalCase &&
    state.dmnResult &&
    state.dmnResult.decision === 'ESCALATE_LEGAL';

  if (!hasEscalatedCase) {
    return `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center max-w-2xl mx-auto">
        <div class="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
        </div>
        <h2 class="text-lg font-bold text-slate-900 mb-2">Fronta právního specialisty je prázdná</h2>
        <p class="text-sm text-slate-600 mb-4">
          Zde se zobrazí případy, které v DMN triáži (<code class="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">Decision_TriazBonity</code>) spadnou do kategorie <strong>Střední riziko</strong> (pravidla <strong>Rule_4</strong> nebo <strong>Rule_5</strong>).
        </p>
        ${
          state.dmnResult
            ? `<p class="text-xs text-slate-500">Aktuální případ byl vyhodnocen pravidlem <strong>${state.dmnResult.ruleId} (${state.dmnResult.riskLevel})</strong>, takže nevyžaduje zásah právníka.</p>`
            : ''
        }
      </div>
    `;
  }

  const { id, property, applicant } = state.rentalCase;
  const res = state.dmnResult;
  const rev = state.legalReview;
  const isAwaitingDecision = state.currentStepIndex === 4 && state.processStatus === 'ACTIVE';

  let statusHeaderBadge = '';
  if (isAwaitingDecision) {
    statusHeaderBadge = `<span class="text-xs font-semibold px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300">Čeká na posouzení výjimky</span>`;
  } else if (rev.decision === 'APPROVED_WITH_DEPOSIT') {
    statusHeaderBadge = `<span class="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">Schváleno majitelem (kauce ${formatCurrency(property.depositCzk)})</span>`;
  } else if (rev.decision === 'REJECTED_BY_OWNER') {
    statusHeaderBadge = `<span class="text-xs font-semibold px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300">Zamítnuto majitelem</span>`;
  }

  const actionControlsHtml = isAwaitingDecision
    ? `
      <div class="pt-5 border-t border-slate-200 space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label for="legal-new-deposit" class="block text-xs font-semibold text-slate-700 mb-1">
              Navýšená vratná kauce při schválení výjimky (Kč)
            </label>
            <input
              type="number"
              id="legal-new-deposit"
              min="${property.rentCzk}"
              step="5000"
              value="${rev.proposedDepositCzk}"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p class="text-[11px] text-slate-500 mt-1">
              Původní kauce: ${formatCurrency(property.depositCzk)} (doporučeno 2× nájem = ${formatCurrency(property.rentCzk * 2)})
            </p>
          </div>
          <div>
            <label for="legal-note" class="block text-xs font-semibold text-slate-700 mb-1">
              Právní stanovisko / podmínka do nájemní smlouvy
            </label>
            <input
              type="text"
              id="legal-note"
              value="${rev.legalNote}"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
          <button
            id="btn-legal-approve"
            type="button"
            class="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition cursor-pointer"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Schválit výjimku majitelem (navýšit kauci)
          </button>

          <button
            id="btn-legal-reject"
            type="button"
            class="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-semibold text-sm transition cursor-pointer"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Zamítnout majitelem
          </button>
        </div>
      </div>
    `
    : `
      <div class="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div class="text-xs text-slate-600">
          <strong>Rozhodnutí zaznamenáno (${rev.reviewedAt}):</strong> ${rev.legalNote || 'Bez poznámky'}
        </div>
        <button
          type="button"
          onclick="switchRole('broker')"
          class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
        >
          Přejít na obrazovku makléře &rarr;
        </button>
      </div>
    `;

  return `
    <div class="max-w-5xl mx-auto space-y-6">
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <span class="text-xs font-mono text-amber-600 font-semibold">Task_PosouditVyjimku &bull; Fronta středního rizika</span>
            <h1 class="text-xl font-bold text-slate-900 mt-0.5">Posouzení bonity a schválení výjimky majitelem</h1>
          </div>
          ${statusHeaderBadge}
        </div>

        <div class="py-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
          <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span class="text-slate-400 block">Případ &amp; Nemovitost</span>
            <span class="font-bold text-slate-900 text-sm block mt-0.5">${id}</span>
            <span class="text-slate-600">${property.title} (nájem ${formatCurrency(property.rentCzk)})</span>
          </div>

          <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span class="text-slate-400 block">Zájemce</span>
            <span class="font-bold text-slate-900 text-sm block mt-0.5">${applicant.fullName}</span>
            <span class="text-slate-600">ISIR/exekuce: <strong>${res.inputs.hasIsirExecution ? 'Ano' : 'Ne'}</strong></span>
          </div>

          <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span class="text-slate-400 block">Příjem &amp; Typ poměru</span>
            <span class="font-bold text-slate-900 text-sm block mt-0.5">${formatCurrency(res.inputs.netIncomeCzk)} / měs.</span>
            <span class="text-slate-600">${res.inputs.employmentType} (poměr <strong>${res.inputs.ratioDisplay}x</strong>)</span>
          </div>

          <div class="p-3.5 rounded-lg bg-amber-50 border border-amber-200">
            <span class="text-amber-700 font-semibold block">Důvod eskalace (DMN)</span>
            <span class="font-mono font-bold text-amber-950 text-sm block mt-0.5">${res.ruleId}: ${res.riskLevel}</span>
            <span class="font-mono text-[11px] text-amber-900">${res.conditionText}</span>
          </div>
        </div>

        ${actionControlsHtml}
      </div>

      ${renderDmnTableCard(res)}
    </div>
  `;
}

function attachLegalListeners() {
  const btnApprove = document.getElementById('btn-legal-approve');
  if (btnApprove) btnApprove.addEventListener('click', () => handleLegalDecision(true));

  const btnReject = document.getElementById('btn-legal-reject');
  if (btnReject) btnReject.addEventListener('click', () => handleLegalDecision(false));
}

// --- AUDITNÍ LOG & HLAVNÍ RENDER ---

function renderAuditLog() {
  const logEl = document.getElementById('audit-log');
  const caseLabel = document.getElementById('case-id-label');

  caseLabel.textContent = state.rentalCase
    ? `Aktivní případ: ${state.rentalCase.id} (${state.rentalCase.property.disposition}, kauce ${formatCurrency(state.rentalCase.property.depositCzk)}, byt: ${state.apartmentStatus})`
    : 'Žádný aktivní případ';

  logEl.innerHTML = state.auditLog
    .map(
      (entry) => `
      <div class="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 hover:bg-slate-50">
        <span class="font-mono text-slate-400 flex-shrink-0">[${entry.timestamp}]</span>
        <span class="font-semibold text-slate-700 flex-shrink-0">${entry.role}</span>
        <span class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-indigo-700 flex-shrink-0 w-fit">${entry.bpmnNode}</span>
        <span class="text-slate-600">${entry.message}</span>
      </div>
    `
    )
    .join('');
}

function renderAll() {
  renderRoleSwitcher();
  renderStepper();
  renderMainWorkspace();
  renderAuditLog();
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-reset-demo').addEventListener('click', resetDemo);
  renderAll();
});
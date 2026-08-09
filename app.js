const MIN_INPUTS = 2;
const MAX_INPUTS = 4;
const DICT_KEYS = ['kobuta', 'general', 'item', 'roma', 'english'];

const state = {
  inputs: ['', ''],
  dictionaries: {},
  cache: {
    mergedWords: new Map(),
    xAnagramIndex: new Map(),
  },
};

const inputsEl = document.getElementById('inputs');
const inputCountLabelEl = document.getElementById('inputCountLabel');
const addInputBtn = document.getElementById('addInputBtn');
const searchBtn = document.getElementById('searchBtn');
const summaryEl = document.getElementById('summary');
const resultsEl = document.getElementById('results');
const errorBoxEl = document.getElementById('errorBox');
const limitCharsToggleEl = document.getElementById('limitCharsToggle');
const limitCharsWrapEl = document.getElementById('limitCharsWrap');
const limitCharsInputEl = document.getElementById('limitCharsInput');
const xWordToggleEl = document.getElementById('xWordToggle');
const xWordDictWrapEl = document.getElementById('xWordDictWrap');
const maxResultsEl = document.getElementById('maxResults');

function normalizeWord(s) {
  return String(s || '').normalize('NFKC').trim().toLowerCase();
}

function splitChars(s) {
  return Array.from(s);
}

function parseDictionary(text) {
  const words = [];
  const seen = new Set();
  for (const raw of text.split(/\r?\n/)) {
    const w = normalizeWord(raw);
    if (!w || seen.has(w)) {
      continue;
    }
    seen.add(w);
    words.push(w);
  }
  return { words };
}

function loadDictionaries() {
  if (typeof EMBEDDED_DICT_TEXT !== 'object' || EMBEDDED_DICT_TEXT === null) {
    throw new Error('内蔵辞書データが見つかりません。dict-data.js を同じフォルダに置いてください。');
  }
  for (const key of DICT_KEYS) {
    const text = EMBEDDED_DICT_TEXT[key];
    if (typeof text !== 'string') {
      throw new Error(`内蔵辞書データ ${key} が壊れています。`);
    }
    state.dictionaries[key] = parseDictionary(text);
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderInputs() {
  inputsEl.innerHTML = '';
  for (let i = 0; i < state.inputs.length; i += 1) {
    const card = document.createElement('div');
    card.className = `input-card c${i + 1}`;
    card.innerHTML = `
      <div class="input-head">
        <span>文字列${i + 1}</span>
        ${
          state.inputs.length > MIN_INPUTS
            ? `<button type="button" class="remove-btn" data-index="${i}" title="この入力フォームを削除"><span class="close-glyph" aria-hidden="true">✕</span></button>`
            : ''
        }
      </div>
      <div class="input-card-body">
        <input id="input${i + 1}" type="text" value="${escapeHtml(state.inputs[i] || '')}" placeholder="文字列を入力" />
      </div>
    `;
    inputsEl.appendChild(card);
  }
  inputCountLabelEl.textContent = `${state.inputs.length} / ${MAX_INPUTS}`;
  addInputBtn.disabled = state.inputs.length >= MAX_INPUTS;
}

function syncInputsFromDom() {
  for (let i = 0; i < state.inputs.length; i += 1) {
    const el = document.getElementById(`input${i + 1}`);
    state.inputs[i] = el ? el.value : '';
  }
}

function selectedDictValues(name) {
  return Array.from(document.querySelectorAll(`input[name="${name}"]:checked`)).map((el) => el.value);
}

function makeDictKey(dictIds) {
  return [...new Set(dictIds)].sort().join('|');
}

function mergedWords(dictIds) {
  const key = makeDictKey(dictIds);
  const cached = state.cache.mergedWords.get(key);
  if (cached) {
    return cached;
  }

  const out = [];
  const seen = new Set();
  for (const id of dictIds) {
    const dict = state.dictionaries[id];
    if (!dict) {
      continue;
    }
    for (const w of dict.words) {
      if (seen.has(w)) {
        continue;
      }
      seen.add(w);
      out.push(w);
    }
  }
  state.cache.mergedWords.set(key, out);
  return out;
}

function makeCountMap(s) {
  const m = new Map();
  for (const ch of splitChars(s)) {
    m.set(ch, (m.get(ch) || 0) + 1);
  }
  return m;
}

function diffWordAsAddedSignature(base, word) {
  const baseCount = makeCountMap(base);
  const wordCount = makeCountMap(word);

  for (const [ch, need] of baseCount) {
    if ((wordCount.get(ch) || 0) < need) {
      return null;
    }
  }

  const added = [];
  for (const [ch, total] of wordCount) {
    const remain = total - (baseCount.get(ch) || 0);
    for (let i = 0; i < remain; i += 1) {
      added.push(ch);
    }
  }
  return added.sort().join('\u0001');
}

function signatureToDisplay(sig) {
  if (!sig) {
    return '(なし)';
  }
  return sig.split('\u0001').join('');
}

function signatureLength(sig) {
  if (!sig) {
    return 0;
  }
  return sig.split('\u0001').length;
}

function buildCandidatesBySignature(base, words) {
  const map = new Map();
  for (const w of words) {
    const sig = diffWordAsAddedSignature(base, w);
    if (sig === null) {
      continue;
    }
    if (!map.has(sig)) {
      map.set(sig, []);
    }
    map.get(sig).push(w);
  }
  return map;
}

function signatureAllowedByChars(sig, allowedChars) {
  if (!allowedChars || allowedChars.size === 0) {
    return true;
  }
  if (!sig) {
    return true;
  }
  const chars = sig.split('\u0001');
  return chars.every((ch) => allowedChars.has(ch));
}

function buildXAnagramIndex(dictIds) {
  const key = makeDictKey(dictIds);
  const cached = state.cache.xAnagramIndex.get(key);
  if (cached) {
    return cached;
  }
  const words = mergedWords(dictIds);
  const index = new Map();
  for (const w of words) {
    const sig = splitChars(w).sort().join('\u0001');
    if (!index.has(sig)) {
      index.set(sig, []);
    }
    index.get(sig).push(w);
  }
  state.cache.xAnagramIndex.set(key, index);
  return index;
}

function setXWordOptionEnabled(enabled) {
  xWordDictWrapEl.classList.toggle('disabled', !enabled);
  xWordDictWrapEl.setAttribute('aria-disabled', String(!enabled));
}

function setLimitCharsEnabled(enabled) {
  limitCharsWrapEl.classList.toggle('disabled', !enabled);
  limitCharsWrapEl.setAttribute('aria-disabled', String(!enabled));
}

function validateInputs() {
  syncInputsFromDom();
  // 空欄も「文字数0の文字列」として検索対象に残す。
  // filter(Boolean) すると入力欄と検索結果の対応までずれてしまうため、
  // フォームの数と同じ要素数を常に維持する。
  const normalized = state.inputs.map((v) => normalizeWord(v));

  const targetDicts = selectedDictValues('targetDict');
  if (targetDicts.length === 0) {
    throw new Error('検索対象の辞書を1つ以上選んでください。');
  }

  const maxResults = Number(maxResultsEl.value);
  if (!Number.isInteger(maxResults) || maxResults < 1) {
    throw new Error('最大表示件数は1以上の整数で入力してください。');
  }

  const useLimitChars = limitCharsToggleEl.checked;
  let allowedCharSet = null;
  if (useLimitChars) {
    const allowedRaw = normalizeWord(limitCharsInputEl.value);
    if (!allowedRaw) {
      throw new Error('使用可能文字を入力してください。');
    }
    allowedCharSet = new Set(splitChars(allowedRaw));
  }

  const useXDictLimit = xWordToggleEl.checked;
  let xDicts = [];
  if (useXDictLimit) {
    xDicts = selectedDictValues('xDict');
    if (xDicts.length === 0) {
      throw new Error('X判定に使う辞書を1つ以上選んでください。');
    }
  }

  return {
    inputs: normalized,
    targetDicts,
    maxResults,
    useLimitChars,
    allowedCharSet,
    useXDictLimit,
    xDicts,
  };
}

function search() {
  errorBoxEl.textContent = '';
  resultsEl.innerHTML = '';

  try {
    const settings = validateInputs();
    const targetWords = mergedWords(settings.targetDicts);
    const candidatesPerInput = settings.inputs.map((base) => buildCandidatesBySignature(base, targetWords));

    const commonKeys = [];
    const [firstMap, ...restMaps] = candidatesPerInput;
    for (const sig of firstMap.keys()) {
      if (settings.useLimitChars && !signatureAllowedByChars(sig, settings.allowedCharSet)) {
        continue;
      }
      if (restMaps.every((m) => m.has(sig))) {
        commonKeys.push(sig);
      }
    }
    // 表示上限を適用する前に短い追加文字列から並べる。
    // 辞書の収録順で先に打ち切ると、短い有用な解が結果から漏れてしまう。
    commonKeys.sort((a, b) => {
      const lengthDiff = signatureLength(a) - signatureLength(b);
      return lengthDiff || signatureToDisplay(a).localeCompare(signatureToDisplay(b), 'ja');
    });

    let xAnagramIndex = null;
    if (settings.useXDictLimit) {
      xAnagramIndex = buildXAnagramIndex(settings.xDicts);
    }

    const allRows = [];
    for (const sig of commonKeys) {
      if (settings.useXDictLimit && !xAnagramIndex.has(sig)) {
        continue;
      }

      const wordsByInput = candidatesPerInput.map((m) => [...new Set(m.get(sig))].sort());
      allRows.push({
        sig,
        xWords: settings.useXDictLimit ? xAnagramIndex.get(sig) : null,
        wordsByInput,
      });
      if (allRows.length >= settings.maxResults) {
        break;
      }
    }

    summaryEl.textContent = `解の数：${allRows.length}`;
    if (allRows.length === 0) {
      resultsEl.innerHTML = '<div class="result-item">ヒットなし</div>';
      return;
    }

    resultsEl.innerHTML = allRows
      .map((r, idx) => {
        const xText = signatureToDisplay(r.sig);
        const xWordList = r.xWords ? [...new Set(r.xWords)].sort() : [];
        const xLabel = settings.useXDictLimit
          ? `追加単語：${xWordList.length > 0 ? xWordList.join(' / ') : xText}`
          : `追加文字列：${xText}`;
        const lines = r.wordsByInput
          .map((words, i) => `<div class="pair-line"><span class="tag c${i + 1}">文字列${i + 1}</span> ${escapeHtml(words.join(' / '))}</div>`)
          .join('');

        return `
          <div class="result-item">
            <div class="x-label">${idx + 1}. ${escapeHtml(xLabel)}</div>
            <div class="hits-grid">${lines}</div>
          </div>
        `;
      })
      .join('');
  } catch (err) {
    summaryEl.textContent = '入力エラー';
    errorBoxEl.textContent = err.message || String(err);
  }
}

function initEvents() {
  addInputBtn.addEventListener('click', () => {
    syncInputsFromDom();
    if (state.inputs.length >= MAX_INPUTS) {
      return;
    }
    state.inputs.push('');
    renderInputs();
  });

  inputsEl.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.remove-btn');
    if (!btn) {
      return;
    }
    const idx = Number(btn.dataset.index);
    if (!Number.isInteger(idx)) {
      return;
    }
    syncInputsFromDom();
    if (state.inputs.length <= MIN_INPUTS) {
      return;
    }
    state.inputs.splice(idx, 1);
    renderInputs();
  });

  limitCharsToggleEl.addEventListener('change', () => {
    setLimitCharsEnabled(limitCharsToggleEl.checked);
  });

  xWordToggleEl.addEventListener('change', () => {
    setXWordOptionEnabled(xWordToggleEl.checked);
  });

  searchBtn.addEventListener('click', search);
}

function init() {
  loadDictionaries();
  renderInputs();
  setLimitCharsEnabled(false);
  setXWordOptionEnabled(false);
  initEvents();
}

init();

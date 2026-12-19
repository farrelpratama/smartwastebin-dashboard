const MQTT_CONFIG = {
  brokerUrl: 'wss://broker.hivemq.com:8884/mqtt',
  topic: 'iot/smartbin/status/kelompokiot5',
  clientId: 'WebDashboard-' + Math.random().toString(16).substring(2, 10)
};

document.getElementById('topicLabel').textContent = MQTT_CONFIG.topic;
UI.initTheme();

let client = null;
let pendingEchoTimer = null;
let autoSimTimer = null;
let autoSimStep = 0;

let appMode = 'live';
let lastLiveData = null;
const liveLogs = [];
const pendingSimEchoes = [];

const AUTO_STEPS = [
  { kapasitas: 20, penuh: false, tutup: 'TERTUTUP' },
  { kapasitas: 45, penuh: false, tutup: 'TERBUKA' },
  { kapasitas: 70, penuh: false, tutup: 'TERTUTUP' },
  { kapasitas: 88, penuh: true, tutup: 'TERTUTUP' },
  { kapasitas: 95, penuh: true, tutup: 'TERTUTUP' }
];

const btnModeLive = document.getElementById('btnModeLive');
const btnModeSim = document.getElementById('btnModeSim');
const btnSimNormal = document.getElementById('btnSimNormal');
const btnSimOpen = document.getElementById('btnSimOpen');
const btnSimFull = document.getElementById('btnSimFull');
const simCapacityInput = document.getElementById('simCapacityInput');
const simCapacityPreview = document.getElementById('simCapacityPreview');
const simLidSelect = document.getElementById('simLidSelect');
const simRuleHint = document.getElementById('simRuleHint');
const simCustomForm = document.getElementById('simCustomForm');
const btnSimCustom = document.getElementById('btnSimCustom');
const btnSimAuto = document.getElementById('btnSimAuto');
const btnClearLog = document.getElementById('btnClearLog');

function recordLiveLog(message) {
  const time = new Date().toLocaleTimeString('id-ID');
  liveLogs.unshift({ time, message });
  if (liveLogs.length > 40) {
    liveLogs.pop();
  }
  if (appMode === 'live') {
    UI.appendLogEntry(time, message);
  } else {
    UI.addLog(message);
  }
}

function updateModeNote() {
  const isConnected = Boolean(client && client.connected);
  if (appMode === 'live') {
    UI.setModeNote(
      isConnected
        ? 'Mode Live aktif: menampilkan data MQTT asli dari broker (atau 0% jika belum ada data live).'
        : 'Mode Live aktif: menunggu koneksi broker MQTT asli (dashboard menampilkan 0% jika belum ada data live).'
    );
  } else {
    UI.setModeNote(
      isConnected
        ? 'Mode Simulasi aktif: tombol simulasi mem-publish payload uji via MQTT tanpa mencampuri cache Live.'
        : 'Mode Simulasi aktif: broker belum terhubung, tombol simulasi berjalan secara lokal.'
    );
  }
}

function pruneExpiredSimEchoes() {
  const now = Date.now();
  while (pendingSimEchoes.length > 0 && pendingSimEchoes[0].expiresAt <= now) {
    pendingSimEchoes.shift();
  }
}

function consumeSimEcho(rawText) {
  pruneExpiredSimEchoes();
  const idx = pendingSimEchoes.findIndex((item) => item.payload === rawText);
  if (idx !== -1) {
    pendingSimEchoes.splice(idx, 1);
    return true;
  }
  return false;
}

if (typeof mqtt !== 'undefined') {
  client = mqtt.connect(MQTT_CONFIG.brokerUrl, {
    clientId: MQTT_CONFIG.clientId,
    clean: true,
    connectTimeout: 4000,
    reconnectPeriod: 3000
  });

  client.on('connect', () => {
    UI.setConnectionState('connected', 'Terhubung ke Broker');
    updateModeNote();
    recordLiveLog(`Terhubung ke ${MQTT_CONFIG.brokerUrl}`);

    client.subscribe(MQTT_CONFIG.topic, (err) => {
      if (!err) {
        recordLiveLog(`Subscribe berhasil: ${MQTT_CONFIG.topic}`);
      } else {
        recordLiveLog(`Subscribe gagal: ${err.message}`);
      }
    });
  });

  client.on('reconnect', () => {
    UI.setConnectionState('connecting', 'Menghubungkan ulang...');
    updateModeNote();
  });

  client.on('offline', () => {
    UI.setConnectionState('disconnected', 'Offline (Simulasi Lokal Tersedia)');
    updateModeNote();
  });

  client.on('error', (err) => {
    UI.setConnectionState('disconnected', 'Koneksi Error (Simulasi Lokal Tersedia)');
    updateModeNote();
    recordLiveLog(`Error MQTT: ${err.message}`);
  });

  client.on('message', (_, payload) => {
    const rawText = payload.toString();

    if (consumeSimEcho(rawText)) {
      if (pendingEchoTimer) {
        clearTimeout(pendingEchoTimer);
        pendingEchoTimer = null;
      }

      if (appMode === 'simulasi') {
        UI.addLog(`Payload MQTT (Simulasi): ${rawText}`);
        try {
          const data = JSON.parse(rawText);
          UI.updateDashboard(data, 'Broker MQTT - Simulasi');
        } catch (e) {
          UI.addLog(`Format JSON simulasi tidak valid: ${e.message}`);
        }
      }
      return;
    }

    try {
      const data = JSON.parse(rawText);
      lastLiveData = data;
      const logMsg = `Payload Live MQTT: ${rawText}`;
      const time = new Date().toLocaleTimeString('id-ID');
      liveLogs.unshift({ time, message: logMsg });
      if (liveLogs.length > 40) {
        liveLogs.pop();
      }

      if (appMode === 'live') {
        UI.appendLogEntry(time, logMsg);
        UI.updateDashboard(data, 'Live MQTT');
      }
    } catch (e) {
      recordLiveLog(`Format JSON tidak valid: ${e.message}`);
    }
  });
} else {
  UI.setConnectionState('disconnected', 'Library MQTT tidak termuat (Simulasi Lokal)');
  recordLiveLog('Library MQTT offline. Aktifkan Mode Simulasi untuk menguji dashboard.');
}

function normalizeTelemetry(payloadObj) {
  const kapasitas = Math.min(Math.max(Math.round(Number(payloadObj.kapasitas)) || 0, 0), 100);
  const penuh = Boolean(payloadObj.penuh) || kapasitas >= 85;
  const tutup = penuh ? 'TERTUTUP' : String(payloadObj.tutup || 'TERTUTUP').toUpperCase();
  return { kapasitas, penuh, tutup };
}

function sendSimulatedTelemetry(payloadObj, label) {
  if (appMode !== 'simulasi') {
    return;
  }

  const normalized = normalizeTelemetry(payloadObj);
  const jsonString = JSON.stringify(normalized);

  if (client && client.connected) {
    pendingSimEchoes.push({ payload: jsonString, expiresAt: Date.now() + 8000 });
    UI.addLog(`[Publish Simulasi - ${label}] ${jsonString}`);

    if (pendingEchoTimer) {
      clearTimeout(pendingEchoTimer);
    }
    pendingEchoTimer = setTimeout(() => {
      pendingEchoTimer = null;
      if (appMode === 'simulasi') {
        UI.updateDashboard(normalized, 'Simulasi Lokal');
      }
    }, 1500);

    client.publish(MQTT_CONFIG.topic, jsonString, { qos: 0 }, (err) => {
      if (err) {
        consumeSimEcho(jsonString);
        if (pendingEchoTimer) {
          clearTimeout(pendingEchoTimer);
          pendingEchoTimer = null;
        }
        UI.addLog(`Publish gagal (${err.message}), beralih ke simulasi lokal.`);
        if (appMode === 'simulasi') {
          UI.updateDashboard(normalized, 'Simulasi Lokal');
        }
      }
    });
  } else {
    UI.addLog(`[Simulasi Lokal - ${label}] ${jsonString}`);
    UI.updateDashboard(normalized, 'Simulasi Lokal');
  }
}

function syncCapacityControls() {
  const val = Number(simCapacityInput.value);
  simCapacityPreview.textContent = String(val);

  if (appMode !== 'simulasi') {
    simLidSelect.disabled = true;
    simRuleHint.textContent = 'Aktifkan Mode Simulasi untuk mengubah kapasitas manual dan mengirim sinyal uji.';
    return;
  }

  if (val >= 85) {
    simLidSelect.value = 'TERTUTUP';
    simLidSelect.disabled = true;
    simRuleHint.textContent =
      'Kapasitas >= 85%: status otomatis menjadi PENUH dan tutup dikunci pada TERTUTUP.';
  } else {
    simLidSelect.disabled = false;
    simRuleHint.textContent =
      'Saat kapasitas mencapai 85%, status otomatis menjadi PENUH dan tutup terkunci.';
  }
}

function stopAutoSimulation() {
  if (autoSimTimer) {
    clearInterval(autoSimTimer);
    autoSimTimer = null;
  }
  btnSimAuto.textContent = 'Mulai Simulasi Bertahap';
  btnSimAuto.setAttribute('aria-pressed', 'false');
}

function setAppMode(mode) {
  appMode = mode === 'simulasi' ? 'simulasi' : 'live';
  const isSim = appMode === 'simulasi';

  btnModeLive.setAttribute('aria-pressed', isSim ? 'false' : 'true');
  btnModeSim.setAttribute('aria-pressed', isSim ? 'true' : 'false');

  btnSimNormal.disabled = !isSim;
  btnSimOpen.disabled = !isSim;
  btnSimFull.disabled = !isSim;
  simCapacityInput.disabled = !isSim;
  btnSimCustom.disabled = !isSim;
  btnSimAuto.disabled = !isSim;

  if (!isSim) {
    stopAutoSimulation();
    if (pendingEchoTimer) {
      clearTimeout(pendingEchoTimer);
      pendingEchoTimer = null;
    }
    pendingSimEchoes.length = 0;

    simCapacityInput.value = '0';
    simLidSelect.value = 'TERTUTUP';
    syncCapacityControls();

    UI.setLogs(
      liveLogs,
      'Mode Live aktif. Cache simulasi dihapus. Menunggu data MQTT dari ESP32...'
    );

    if (lastLiveData !== null) {
      UI.updateDashboard(lastLiveData, 'Live MQTT');
    } else {
      UI.resetDashboard();
    }
  } else {
    syncCapacityControls();
    UI.addLog('Mode Simulasi aktif. Anda dapat mengirim sinyal uji normal atau penuh.');
  }

  updateModeNote();
}

btnModeLive.addEventListener('click', () => {
  setAppMode('live');
});

btnModeSim.addEventListener('click', () => {
  setAppMode('simulasi');
});

btnSimNormal.addEventListener('click', () => {
  sendSimulatedTelemetry({ kapasitas: 35, penuh: false, tutup: 'TERTUTUP' }, 'Normal');
});

btnSimOpen.addEventListener('click', () => {
  sendSimulatedTelemetry({ kapasitas: 55, penuh: false, tutup: 'TERBUKA' }, 'Buang Sampah');
});

btnSimFull.addEventListener('click', () => {
  sendSimulatedTelemetry({ kapasitas: 92, penuh: true, tutup: 'TERTUTUP' }, 'Penuh');
});

simCapacityInput.addEventListener('input', syncCapacityControls);

simCustomForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (appMode !== 'simulasi') {
    return;
  }
  const kapasitas = Number(simCapacityInput.value);
  const tutup = kapasitas >= 85 ? 'TERTUTUP' : simLidSelect.value;
  sendSimulatedTelemetry({ kapasitas, penuh: kapasitas >= 85, tutup }, 'Manual');
});

btnSimAuto.addEventListener('click', () => {
  if (appMode !== 'simulasi') {
    return;
  }

  if (autoSimTimer) {
    stopAutoSimulation();
    UI.addLog('Simulasi bertahap dihentikan.');
    return;
  }

  autoSimStep = 0;
  btnSimAuto.textContent = 'Hentikan Simulasi Bertahap';
  btnSimAuto.setAttribute('aria-pressed', 'true');

  sendSimulatedTelemetry(AUTO_STEPS[autoSimStep], `Bertahap (${autoSimStep + 1}/${AUTO_STEPS.length})`);
  autoSimTimer = setInterval(() => {
    autoSimStep = (autoSimStep + 1) % AUTO_STEPS.length;
    sendSimulatedTelemetry(
      AUTO_STEPS[autoSimStep],
      `Bertahap (${autoSimStep + 1}/${AUTO_STEPS.length})`
    );
  }, 2500);
});

btnClearLog.addEventListener('click', () => {
  if (appMode === 'live') {
    liveLogs.length = 0;
  }
  UI.clearLog();
});

setAppMode('live');

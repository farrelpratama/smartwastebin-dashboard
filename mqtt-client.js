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

const AUTO_STEPS = [
  { kapasitas: 20, penuh: false, tutup: 'TERTUTUP' },
  { kapasitas: 45, penuh: false, tutup: 'TERBUKA' },
  { kapasitas: 70, penuh: false, tutup: 'TERTUTUP' },
  { kapasitas: 88, penuh: true, tutup: 'TERTUTUP' },
  { kapasitas: 95, penuh: true, tutup: 'TERTUTUP' }
];

if (typeof mqtt !== 'undefined') {
  client = mqtt.connect(MQTT_CONFIG.brokerUrl, {
    clientId: MQTT_CONFIG.clientId,
    clean: true,
    connectTimeout: 4000,
    reconnectPeriod: 3000
  });

  client.on('connect', () => {
    UI.setConnectionState('connected', 'Terhubung ke Broker');
    UI.addLog(`Terhubung ke ${MQTT_CONFIG.brokerUrl}`);

    client.subscribe(MQTT_CONFIG.topic, (err) => {
      if (!err) {
        UI.addLog(`Subscribe berhasil: ${MQTT_CONFIG.topic}`);
      } else {
        UI.addLog(`Subscribe gagal: ${err.message}`);
      }
    });
  });

  client.on('reconnect', () => {
    UI.setConnectionState('connecting', 'Menghubungkan ulang...');
  });

  client.on('offline', () => {
    UI.setConnectionState('disconnected', 'Offline (Simulasi Lokal Aktif)');
  });

  client.on('error', (err) => {
    UI.setConnectionState('disconnected', 'Koneksi Error (Simulasi Lokal Aktif)');
    UI.addLog(`Error MQTT: ${err.message}`);
  });

  client.on('message', (_, payload) => {
    if (pendingEchoTimer) {
      clearTimeout(pendingEchoTimer);
      pendingEchoTimer = null;
    }

    const rawText = payload.toString();
    UI.addLog(`Payload MQTT: ${rawText}`);

    try {
      const data = JSON.parse(rawText);
      UI.updateDashboard(data, 'Broker MQTT');
    } catch (e) {
      UI.addLog(`Format JSON tidak valid: ${e.message}`);
    }
  });
} else {
  UI.setConnectionState('disconnected', 'Library MQTT tidak termuat (Simulasi Lokal)');
  UI.addLog('Library MQTT offline. Panel simulasi berjalan dalam mode lokal.');
}

function normalizeTelemetry(payloadObj) {
  const kapasitas = Math.min(Math.max(Math.round(Number(payloadObj.kapasitas)) || 0, 0), 100);
  const penuh = Boolean(payloadObj.penuh) || kapasitas >= 85;
  const tutup = penuh ? 'TERTUTUP' : String(payloadObj.tutup || 'TERTUTUP').toUpperCase();
  return { kapasitas, penuh, tutup };
}

function sendSimulatedTelemetry(payloadObj, label) {
  const normalized = normalizeTelemetry(payloadObj);
  const jsonString = JSON.stringify(normalized);

  if (client && client.connected) {
    UI.addLog(`[Publish Simulasi - ${label}] ${jsonString}`);
    if (pendingEchoTimer) {
      clearTimeout(pendingEchoTimer);
    }
    pendingEchoTimer = setTimeout(() => {
      pendingEchoTimer = null;
      UI.updateDashboard(normalized, 'Simulasi Lokal');
    }, 1500);

    client.publish(MQTT_CONFIG.topic, jsonString, { qos: 0 }, (err) => {
      if (err) {
        if (pendingEchoTimer) {
          clearTimeout(pendingEchoTimer);
          pendingEchoTimer = null;
        }
        UI.addLog(`Publish gagal (${err.message}), beralih ke simulasi lokal.`);
        UI.updateDashboard(normalized, 'Simulasi Lokal');
      }
    });
  } else {
    UI.addLog(`[Simulasi Lokal - ${label}] ${jsonString}`);
    UI.updateDashboard(normalized, 'Simulasi Lokal');
  }
}

const btnSimNormal = document.getElementById('btnSimNormal');
const btnSimOpen = document.getElementById('btnSimOpen');
const btnSimFull = document.getElementById('btnSimFull');
const simCapacityInput = document.getElementById('simCapacityInput');
const simCapacityPreview = document.getElementById('simCapacityPreview');
const simLidSelect = document.getElementById('simLidSelect');
const simRuleHint = document.getElementById('simRuleHint');
const simCustomForm = document.getElementById('simCustomForm');
const btnSimAuto = document.getElementById('btnSimAuto');
const btnSimReset = document.getElementById('btnSimReset');
const btnClearLog = document.getElementById('btnClearLog');

function syncCapacityControls() {
  const val = Number(simCapacityInput.value);
  simCapacityPreview.textContent = String(val);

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
syncCapacityControls();

simCustomForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const kapasitas = Number(simCapacityInput.value);
  const tutup = kapasitas >= 85 ? 'TERTUTUP' : simLidSelect.value;
  sendSimulatedTelemetry({ kapasitas, penuh: kapasitas >= 85, tutup }, 'Manual');
});

function stopAutoSimulation() {
  if (autoSimTimer) {
    clearInterval(autoSimTimer);
    autoSimTimer = null;
  }
  btnSimAuto.textContent = 'Mulai Simulasi Bertahap';
  btnSimAuto.setAttribute('aria-pressed', 'false');
}

btnSimAuto.addEventListener('click', () => {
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

btnSimReset.addEventListener('click', () => {
  stopAutoSimulation();
  if (pendingEchoTimer) {
    clearTimeout(pendingEchoTimer);
    pendingEchoTimer = null;
  }
  simCapacityInput.value = '0';
  simLidSelect.value = 'TERTUTUP';
  syncCapacityControls();
  UI.resetDashboard();
  UI.addLog('Simulasi direset ke kondisi awal (0%).');
});

btnClearLog.addEventListener('click', () => {
  UI.clearLog();
});
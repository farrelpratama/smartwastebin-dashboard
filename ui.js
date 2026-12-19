const UI = {
  elements: {
    connDot: document.getElementById('connDot'),
    connText: document.getElementById('connText'),
    alertBanner: document.getElementById('alertBanner'),
    capacityValue: document.getElementById('capacityValue'),
    capacityProgress: document.getElementById('capacityProgress'),
    capacityBar: document.getElementById('capacityBar'),
    binStatusBadge: document.getElementById('binStatusBadge'),
    binStatusDesc: document.getElementById('binStatusDesc'),
    lidStatusBadge: document.getElementById('lidStatusBadge'),
    lidStatusDesc: document.getElementById('lidStatusDesc'),
    logBox: document.getElementById('logBox'),
    lastUpdate: document.getElementById('lastUpdate'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    simModeNote: document.getElementById('simModeNote')
  },

  setConnectionState(status, text) {
    this.elements.connDot.className = `dot ${status || 'connecting'}`;
    this.elements.connText.textContent = text;
  },

  setModeNote(text) {
    if (this.elements.simModeNote) {
      this.elements.simModeNote.textContent = text;
    }
  },

  appendLogEntry(timeText, message) {
    const entry = document.createElement('div');
    entry.className = 'log-entry';

    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = `[${timeText}]`;

    entry.appendChild(timeSpan);
    entry.appendChild(document.createTextNode(` ${message}`));
    this.elements.logBox.prepend(entry);

    while (this.elements.logBox.children.length > 40) {
      this.elements.logBox.removeChild(this.elements.logBox.lastChild);
    }
  },

  addLog(message) {
    const now = new Date().toLocaleTimeString('id-ID');
    this.appendLogEntry(now, message);
    return now;
  },

  setLogs(entries, emptyMessage) {
    this.elements.logBox.innerHTML = '';
    if (!entries || entries.length === 0) {
      this.addLog(emptyMessage);
      return;
    }

    for (let i = entries.length - 1; i >= 0; i -= 1) {
      this.appendLogEntry(entries[i].time, entries[i].message);
    }
  },

  clearLog() {
    this.elements.logBox.innerHTML = '';
    this.addLog('Log dibersihkan. Menunggu paket telemetri berikutnya.');
  },

  resetDashboard() {
    this.elements.capacityValue.textContent = '0%';
    this.elements.capacityBar.style.width = '0%';
    this.elements.capacityBar.style.backgroundColor = 'var(--bar-green)';
    this.elements.capacityProgress.setAttribute('aria-valuenow', '0');

    this.elements.binStatusBadge.textContent = 'MENUNGGU DATA';
    this.elements.binStatusBadge.className = 'status-pill status-idle';
    this.elements.binStatusDesc.textContent =
      'Belum ada paket MQTT masuk. Jalankan perangkat ESP32 atau gunakan panel simulasi di bawah.';
    this.elements.alertBanner.hidden = true;

    this.elements.lidStatusBadge.textContent = 'TERTUTUP';
    this.elements.lidStatusBadge.className = 'status-pill status-closed';
    this.elements.lidStatusDesc.textContent = 'Servo SG90 pada posisi 0 derajat (tertutup).';

    this.elements.lastUpdate.textContent = 'Belum ada pembaruan';
  },

  updateDashboard(data, sourceLabel = 'Broker MQTT') {
    const kapasitas = Math.min(Math.max(Math.round(Number(data.kapasitas)) || 0, 0), 100);
    this.elements.capacityValue.textContent = `${kapasitas}%`;
    this.elements.capacityBar.style.width = `${kapasitas}%`;
    this.elements.capacityProgress.setAttribute('aria-valuenow', String(kapasitas));

    if (kapasitas >= 85) {
      this.elements.capacityBar.style.backgroundColor = 'var(--bar-red)';
    } else if (kapasitas >= 60) {
      this.elements.capacityBar.style.backgroundColor = 'var(--bar-yellow)';
    } else {
      this.elements.capacityBar.style.backgroundColor = 'var(--bar-green)';
    }

    const isPenuh = Boolean(data.penuh) || kapasitas >= 85;
    if (isPenuh) {
      this.elements.binStatusBadge.textContent = 'PENUH (TERKUNCI)';
      this.elements.binStatusBadge.className = 'status-pill status-full';
      this.elements.binStatusDesc.textContent =
        'Kapasitas mencapai batas aman (85%). Tutup dikunci agar sampah tidak meluap.';
      this.elements.alertBanner.hidden = false;
    } else {
      this.elements.binStatusBadge.textContent = 'NORMAL (TERSEDIA)';
      this.elements.binStatusBadge.className = 'status-pill status-ok';
      this.elements.binStatusDesc.textContent =
        'Ruang tempat sampah masih tersedia dan siap menerima sampah.';
      this.elements.alertBanner.hidden = true;
    }

    const statusTutup = isPenuh ? 'TERTUTUP' : String(data.tutup || 'TERTUTUP').toUpperCase();
    this.elements.lidStatusBadge.textContent = statusTutup;
    this.elements.lidStatusBadge.className =
      statusTutup === 'TERBUKA' ? 'status-pill status-open' : 'status-pill status-closed';
    this.elements.lidStatusDesc.textContent =
      statusTutup === 'TERBUKA'
        ? 'Servo SG90 pada posisi 90 derajat (terbuka).'
        : 'Servo SG90 pada posisi 0 derajat (tertutup).';

    const now = new Date().toLocaleTimeString('id-ID');
    this.elements.lastUpdate.textContent = `Pembaruan terakhir: ${now} (${sourceLabel})`;
  },

  applyTheme(theme) {
    const normalized = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = normalized;

    try {
      localStorage.setItem('smartbin-theme', normalized);
    } catch (_) {
      // Ignore storage errors in restricted contexts
    }

    if (this.elements.themeToggleBtn) {
      const isLight = normalized === 'light';
      this.elements.themeToggleBtn.textContent = isLight ? 'Tema Gelap' : 'Tema Terang';
      this.elements.themeToggleBtn.setAttribute('aria-pressed', isLight ? 'true' : 'false');
    }
  },

  initTheme() {
    let saved = 'dark';
    try {
      saved = localStorage.getItem('smartbin-theme') || 'dark';
    } catch (_) {
      saved = 'dark';
    }
    this.applyTheme(saved);

    if (this.elements.themeToggleBtn) {
      this.elements.themeToggleBtn.addEventListener('click', () => {
        const current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
        this.applyTheme(current === 'light' ? 'dark' : 'light');
      });
    }
  }
};

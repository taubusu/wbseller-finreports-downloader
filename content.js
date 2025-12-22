(() => {
  const STATE = {
    selectedIds: new Set()
  };

  // --- 1. UI Rendering ---
  function renderPanel() {
    if (document.getElementById('wb-pro-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'wb-pro-panel';
    // SVG иконки инлайном для надежности
    const chevronSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
    const downloadSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`;

    panel.innerHTML = `
      <div id="wb-pro-header">
        <div class="wb-pro-title-group">
          <div class="wb-pro-logo">WB</div>
          <div>
            <div class="wb-pro-title">MPA FinReports Downloader</div>
            <div class="wb-pro-subtitle">
              <span id="wb-status-dot" class="wb-status-dot"></span>
              <span id="wb-status-text">Connecting...</span>
            </div>
          </div>
        </div>
        <button id="wb-pro-toggle-btn">${chevronSvg}</button>
      </div>

      <div id="wb-pro-content">
        <div class="wb-pro-actions">
          <button id="wb-action-all" class="wb-pro-btn">Выбрать все</button>
          <button id="wb-action-clear" class="wb-pro-btn">Сбросить</button>
        </div>
        
        <button id="wb-pro-download">
          ${downloadSvg}
          <span>Скачать отчеты</span>
          <span class="wb-pro-badge" id="wb-counter">0</span>
          <div class="wb-pro-loader" id="wb-loader"></div>
        </button>
      </div>
    `;

    document.body.appendChild(panel);
    bindEvents(panel);
    
    // Проверка токена сразу
    checkToken();
    setInterval(checkToken, 5000);
  }

  // --- 2. Event Binding ---
  function bindEvents(panel) {
    const header = panel.querySelector('#wb-pro-header');
    const toggleBtn = panel.querySelector('#wb-pro-toggle-btn');
    const downloadBtn = panel.querySelector('#wb-pro-download');

    // Логика сворачивания (Toggle Class)
    const togglePanel = () => {
      panel.classList.toggle('collapsed');
    };

    header.addEventListener('click', togglePanel);
    
    // Предотвращаем всплытие клика на кнопке, чтобы не было двойного срабатывания, если кнопка внутри хедера
    toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanel();
    });

    // Кнопки действий
    panel.querySelector('#wb-action-all').addEventListener('click', (e) => {
        e.stopPropagation(); // Чтобы не сворачивалось при клике
        document.querySelectorAll('.wb-pro-checkbox').forEach(cb => {
            cb.checked = true;
            STATE.selectedIds.add(cb.dataset.id);
        });
        updateUI();
    });

    panel.querySelector('#wb-action-clear').addEventListener('click', (e) => {
        e.stopPropagation();
        document.querySelectorAll('.wb-pro-checkbox').forEach(cb => {
            cb.checked = false;
        });
        STATE.selectedIds.clear();
        updateUI();
    });

    downloadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleDownload();
    });
  }

  // --- 3. Table Interaction ---
  // Функция поиска ID отчета. Основана на атрибуте data-name="Chips", который есть в вашем коде.
  function getReportId(row) {
    try {
        const chip = row.querySelector('button[data-name="Chips"]');
        if (!chip) return null;
        // В коде WB текст лежит либо в Chips__text, либо прямо в кнопке
        return chip.textContent.replace(/[^\d]/g, '') || null; // Оставляем только цифры
    } catch(e) { return null; }
  }

  function injectCheckboxes() {
    // Селектор стал универсальным
    const rows = document.querySelectorAll('[class*="Reports-table-row"]');
    
    rows.forEach(row => {
        // Защита от дублей
        if (row.querySelector('.wb-pro-checkbox-container')) return;

        const reportId = getReportId(row);
        if (!reportId) return;

        // Создаем контейнер чекбокса
        const container = document.createElement('div');
        container.className = 'wb-pro-checkbox-container';
        
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'wb-pro-checkbox';
        cb.dataset.id = reportId;

        // Восстановление состояния
        if (STATE.selectedIds.has(reportId)) cb.checked = true;

        cb.addEventListener('change', (e) => {
            if (e.target.checked) STATE.selectedIds.add(reportId);
            else STATE.selectedIds.delete(reportId);
            updateUI();
        });

        container.appendChild(cb);

        // Вставляем в начало первой ячейки
        const firstCell = row.firstElementChild;
        if (firstCell) {
            // Принудительно ставим flex, чтобы не ломать верстку
            firstCell.style.display = 'flex';
            firstCell.style.alignItems = 'center';
            firstCell.insertBefore(container, firstCell.firstChild);
        }
    });
  }

  function updateUI() {
    document.getElementById('wb-counter').textContent = STATE.selectedIds.size;
  }

  function checkToken() {
    chrome.runtime.sendMessage({ action: 'checkToken' }, (resp) => {
        const dot = document.getElementById('wb-status-dot');
        const text = document.getElementById('wb-status-text');
        if(!dot) return;

        if (resp && resp.hasToken) {
            dot.className = 'wb-status-dot online';
            text.textContent = 'Ready';
            text.style.color = '#10b981';
        } else {
            dot.className = 'wb-status-dot offline';
            text.textContent = 'No Token';
            text.style.color = '#ef4444';
        }
    });
  }

  function handleDownload() {
    const ids = Array.from(STATE.selectedIds);
    if (!ids.length) {
        alert("Выберите отчеты"); // Можно заменить на красивый тост, если нужно
        return;
    }

    const btn = document.getElementById('wb-pro-download');
    const loader = document.getElementById('wb-loader');
    
    btn.disabled = true;
    loader.style.width = '5%';

    chrome.runtime.sendMessage({ action: 'downloadReports', ids }, (response) => {
        if(chrome.runtime.lastError) console.error(chrome.runtime.lastError);
    });
  }

  // Listeners from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'downloadProgress') {
        const loader = document.getElementById('wb-loader');
        if(loader) loader.style.width = msg.percent + '%';
    }
    if (msg.action === 'downloadComplete') {
        const loader = document.getElementById('wb-loader');
        const btn = document.getElementById('wb-pro-download');
        if(loader) loader.style.width = '100%';
        setTimeout(() => {
            if(loader) loader.style.width = '0%';
            if(btn) btn.disabled = false;
        }, 1000);
    }
  });

  // Watcher
  const observer = new MutationObserver(() => injectCheckboxes());
  observer.observe(document.body, { childList: true, subtree: true });

  // Init
  renderPanel();
  injectCheckboxes();
})();
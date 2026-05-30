(() => {
  const STORAGE_KEY = "estes-family-dashboard-v1";
  const MEMORY_DB = "estes-family-memories";
  const MEMORY_STORE = "photos";
  const MEMORY_FALLBACK_KEY = "estes-family-memories-fallback";

  const currency = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2
  });

  const dateFormat = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric"
  });

  const monthFormat = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric"
  });

  const shortDate = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric"
  });

  const defaults = {
    budgetLimit: 0,
    transactions: [],
    events: [],
    tasks: {
      daily: [
        makeTask("Tidy main spaces"),
        makeTask("Check budget notes")
      ],
      monthly: [
        makeTask("Review subscriptions"),
        makeTask("Plan family calendar")
      ],
      yearly: [
        makeTask("Review insurance"),
        makeTask("Set family priorities")
      ]
    },
    goals: []
  };

  let state = loadState();
  let calendarView = startOfMonth(new Date());
  let memoryItems = [];
  let memoryIndex = 0;
  let slideTimer = null;

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    document.getElementById("todayLine").textContent = dateFormat.format(new Date());
    setDefaultInputs();
    bindTabs();
    bindBudget();
    bindCalendar();
    bindMemories();
    bindTasks();
    bindGoals();
    renderAll();
    loadMemories();
    registerMobileApp();
  }

  function setDefaultInputs() {
    const today = toDateKey(new Date());
    document.getElementById("transactionDate").value = today;
    document.getElementById("eventDate").value = today;
    document.getElementById("budgetMonth").value = today.slice(0, 7);
    document.getElementById("budgetLimitInput").value = state.budgetLimit || "";
  }

  function bindTabs() {
    document.querySelectorAll(".tab-button").forEach((button) => {
      button.addEventListener("click", () => {
        const tab = button.dataset.tab;
        document.querySelectorAll(".tab-button").forEach((item) => {
          const isActive = item.dataset.tab === tab;
          item.classList.toggle("is-active", isActive);
          item.setAttribute("aria-selected", String(isActive));
        });
        document.querySelectorAll(".tab-panel").forEach((panel) => {
          const isActive = panel.dataset.panel === tab;
          panel.classList.toggle("is-active", isActive);
          panel.hidden = !isActive;
        });
      });
    });
  }

  function bindBudget() {
    document.getElementById("budgetMonth").addEventListener("change", renderBudget);
    document.getElementById("saveBudgetLimit").addEventListener("click", () => {
      const value = Number(document.getElementById("budgetLimitInput").value);
      state.budgetLimit = Number.isFinite(value) && value > 0 ? value : 0;
      saveState();
      renderBudget();
    });

    document.getElementById("transactionForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const amount = Number(document.getElementById("transactionAmount").value);
      if (!Number.isFinite(amount) || amount <= 0) return;

      state.transactions.push({
        id: createId(),
        date: document.getElementById("transactionDate").value,
        type: document.getElementById("transactionType").value,
        amount,
        category: document.getElementById("transactionCategory").value,
        note: document.getElementById("transactionNote").value.trim()
      });

      saveState();
      event.currentTarget.reset();
      document.getElementById("transactionDate").value = toDateKey(new Date());
      document.getElementById("transactionType").value = "expense";
      renderBudget();
    });

    document.getElementById("transactionRows").addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete-transaction]");
      if (!button) return;
      state.transactions = state.transactions.filter((item) => item.id !== button.dataset.deleteTransaction);
      saveState();
      renderBudget();
    });

    document.getElementById("clearMonthTransactions").addEventListener("click", () => {
      const month = document.getElementById("budgetMonth").value;
      const hasItems = state.transactions.some((item) => item.date.startsWith(month));
      if (!hasItems) return;
      if (!window.confirm("Clear all transactions for this month?")) return;
      state.transactions = state.transactions.filter((item) => !item.date.startsWith(month));
      saveState();
      renderBudget();
    });
  }

  function bindCalendar() {
    document.getElementById("prevMonth").addEventListener("click", () => {
      calendarView = new Date(calendarView.getFullYear(), calendarView.getMonth() - 1, 1);
      renderCalendar();
    });

    document.getElementById("nextMonth").addEventListener("click", () => {
      calendarView = new Date(calendarView.getFullYear(), calendarView.getMonth() + 1, 1);
      renderCalendar();
    });

    document.getElementById("todayMonth").addEventListener("click", () => {
      calendarView = startOfMonth(new Date());
      renderCalendar();
    });

    document.getElementById("eventForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const title = document.getElementById("eventTitle").value.trim();
      const date = document.getElementById("eventDate").value;
      const color = document.getElementById("eventColor").value;
      if (!title || !date) return;

      state.events.push({ id: createId(), title, date, color });
      saveState();
      event.currentTarget.reset();
      document.getElementById("eventDate").value = toDateKey(new Date());
      document.getElementById("eventColor").value = "#217975";
      renderCalendar();
    });

    document.getElementById("calendarGrid").addEventListener("click", deleteEventFromButton);
    document.getElementById("upcomingEvents").addEventListener("click", deleteEventFromButton);
  }

  function bindMemories() {
    document.getElementById("memoryUpload").addEventListener("change", async (event) => {
      const files = Array.from(event.target.files || []).filter((file) => file.type.startsWith("image/"));
      for (const file of files) {
        const dataUrl = await fileToDataUrl(file);
        await addMemory({
          id: createId(),
          name: file.name,
          dataUrl,
          createdAt: new Date().toISOString()
        });
      }
      event.target.value = "";
      await loadMemories();
    });

    document.getElementById("prevMemory").addEventListener("click", () => shiftMemory(-1));
    document.getElementById("nextMemory").addEventListener("click", () => shiftMemory(1));
    document.getElementById("playMemory").addEventListener("click", toggleSlideshow);
    document.getElementById("deleteMemory").addEventListener("click", async () => {
      if (!memoryItems.length) return;
      if (!window.confirm("Delete this picture from Memories?")) return;
      const current = memoryItems[memoryIndex];
      await removeMemory(current.id);
      memoryIndex = Math.max(0, memoryIndex - 1);
      await loadMemories();
    });

    document.getElementById("memoryGallery").addEventListener("click", (event) => {
      const button = event.target.closest("[data-memory-index]");
      if (!button) return;
      memoryIndex = Number(button.dataset.memoryIndex);
      renderMemories();
    });
  }

  function bindTasks() {
    document.querySelectorAll(".task-form").forEach((form) => {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const cadence = form.dataset.cadence;
        const input = form.querySelector("input");
        const text = input.value.trim();
        if (!text) return;
        state.tasks[cadence].push(makeTask(text));
        input.value = "";
        saveState();
        renderTasks();
      });
    });

    document.getElementById("checklistGrid").addEventListener("change", (event) => {
      const checkbox = event.target.closest("[data-task-id]");
      if (!checkbox) return;
      const cadence = checkbox.dataset.cadence;
      const task = state.tasks[cadence].find((item) => item.id === checkbox.dataset.taskId);
      if (!task) return;
      task.done = checkbox.checked;
      saveState();
      renderTasks();
    });

    document.getElementById("checklistGrid").addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete-task]");
      if (!button) return;
      const cadence = button.dataset.cadence;
      state.tasks[cadence] = state.tasks[cadence].filter((item) => item.id !== button.dataset.deleteTask);
      saveState();
      renderTasks();
    });
  }

  function bindGoals() {
    document.getElementById("goalForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const title = document.getElementById("goalTitle").value.trim();
      const target = Number(document.getElementById("goalTarget").value);
      const current = Number(document.getElementById("goalCurrent").value || 0);
      if (!title || !Number.isFinite(target) || target <= 0) return;

      state.goals.push({
        id: createId(),
        title,
        target,
        current: Number.isFinite(current) && current > 0 ? current : 0,
        due: document.getElementById("goalDue").value
      });
      saveState();
      event.currentTarget.reset();
      renderGoals();
    });

    document.getElementById("goalList").addEventListener("change", (event) => {
      const input = event.target.closest("[data-goal-current]");
      if (!input) return;
      const goal = state.goals.find((item) => item.id === input.dataset.goalCurrent);
      if (!goal) return;
      const value = Number(input.value);
      goal.current = Number.isFinite(value) && value >= 0 ? value : 0;
      saveState();
      renderGoals();
    });

    document.getElementById("goalList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete-goal]");
      if (!button) return;
      state.goals = state.goals.filter((item) => item.id !== button.dataset.deleteGoal);
      saveState();
      renderGoals();
    });
  }

  function renderAll() {
    renderBudget();
    renderCalendar();
    renderTasks();
    renderGoals();
    renderHome();
  }

  function renderBudget() {
    const month = document.getElementById("budgetMonth").value;
    const items = state.transactions
      .filter((item) => item.date.startsWith(month))
      .sort((a, b) => b.date.localeCompare(a.date));

    const income = items.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expenses = items.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
    const remaining = income - expenses;
    const limit = Number(state.budgetLimit || 0);
    const limitLeft = limit ? limit - expenses : remaining;
    const usedPercent = limit ? Math.min(100, Math.round((expenses / limit) * 100)) : 0;

    document.getElementById("incomeTotal").textContent = currency.format(income);
    document.getElementById("expenseTotal").textContent = currency.format(expenses);
    document.getElementById("remainingTotal").textContent = currency.format(remaining);
    document.getElementById("limitLeft").textContent = currency.format(limitLeft);
    document.getElementById("budgetProgressText").textContent = `${usedPercent}%`;
    document.getElementById("budgetProgress").style.width = `${usedPercent}%`;
    document.getElementById("budgetLimitInput").value = limit || "";

    const rows = document.getElementById("transactionRows");
    rows.replaceChildren();
    items.forEach((item) => {
      const row = document.createElement("tr");
      appendCell(row, item.date);
      appendCell(row, titleCase(item.type));
      appendCell(row, item.category);
      appendCell(row, item.note || "-");
      const money = appendCell(row, `${item.type === "expense" ? "-" : ""}${currency.format(item.amount)}`);
      money.className = "money-cell";
      const action = document.createElement("td");
      action.className = "remove-cell";
      action.innerHTML = `<button class="remove-button" type="button" aria-label="Remove transaction" data-delete-transaction="${item.id}">&times;</button>`;
      row.append(action);
      rows.append(row);
    });

    document.getElementById("emptyTransactions").classList.toggle("is-visible", items.length === 0);
    renderCategoryBreakdown(items);
    renderHome();
  }

  function renderCategoryBreakdown(items) {
    const breakdown = document.getElementById("categoryBreakdown");
    breakdown.replaceChildren();
    const expenses = items.filter((item) => item.type === "expense");
    const byCategory = expenses.reduce((map, item) => {
      map.set(item.category, (map.get(item.category) || 0) + item.amount);
      return map;
    }, new Map());

    if (!byCategory.size) {
      const empty = document.createElement("p");
      empty.className = "empty-state is-visible";
      empty.textContent = "No spending categories yet.";
      breakdown.append(empty);
      return;
    }

    Array.from(byCategory.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .forEach(([category, amount]) => {
        const row = document.createElement("div");
        row.className = "category-row";
        row.innerHTML = `<span>${escapeHtml(category)}</span><strong>${currency.format(amount)}</strong>`;
        breakdown.append(row);
      });
  }

  function renderCalendar() {
    document.getElementById("calendarMonthLabel").textContent = monthFormat.format(calendarView);
    const grid = document.getElementById("calendarGrid");
    grid.replaceChildren();

    const firstDay = new Date(calendarView.getFullYear(), calendarView.getMonth(), 1);
    const start = new Date(firstDay);
    start.setDate(firstDay.getDate() - firstDay.getDay());
    const todayKey = toDateKey(new Date());

    for (let index = 0; index < 42; index += 1) {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      const key = toDateKey(date);
      const dayEvents = state.events
        .filter((item) => item.date === key)
        .sort((a, b) => a.title.localeCompare(b.title));

      const cell = document.createElement("article");
      cell.className = "day-cell";
      cell.classList.toggle("is-muted", date.getMonth() !== calendarView.getMonth());
      cell.classList.toggle("is-today", key === todayKey);

      const number = document.createElement("div");
      number.className = "day-number";
      number.textContent = date.getDate();
      cell.append(number);

      const eventWrap = document.createElement("div");
      eventWrap.className = "day-events";
      dayEvents.forEach((item) => {
        const chip = document.createElement("div");
        chip.className = "event-chip";
        chip.style.backgroundColor = safeColor(item.color);
        chip.innerHTML = `<span>${escapeHtml(item.title)}</span><button type="button" aria-label="Remove ${escapeHtml(item.title)}" data-delete-event="${item.id}">&times;</button>`;
        eventWrap.append(chip);
      });
      cell.append(eventWrap);
      grid.append(cell);
    }

    renderUpcomingEvents();
    renderHome();
  }

  function renderUpcomingEvents() {
    const list = document.getElementById("upcomingEvents");
    list.replaceChildren();
    const today = toDateKey(new Date());
    const upcoming = state.events
      .filter((item) => item.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 8);

    if (!upcoming.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state is-visible";
      empty.textContent = "No upcoming events.";
      list.append(empty);
      return;
    }

    upcoming.forEach((item) => {
      const row = document.createElement("div");
      row.className = "upcoming-item";
      row.innerHTML = `
        <span class="color-dot" style="background:${safeColor(item.color)}"></span>
        <div><strong>${escapeHtml(item.title)}</strong><span>${shortDate.format(parseLocalDate(item.date))}</span></div>
        <button class="remove-button" type="button" aria-label="Remove event" data-delete-event="${item.id}">&times;</button>
      `;
      list.append(row);
    });
  }

  function renderMemories() {
    const slide = document.getElementById("memorySlide");
    const caption = document.getElementById("memoryCaption");
    const counter = document.getElementById("memoryCounter");
    const gallery = document.getElementById("memoryGallery");
    const empty = document.getElementById("emptyMemories");

    gallery.replaceChildren();
    if (!memoryItems.length) {
      memoryIndex = 0;
      slide.src = "./assets/family-command-center.png";
      caption.textContent = "No photos yet.";
      counter.textContent = "0 / 0";
      empty.classList.add("is-visible");
      renderHome();
      return;
    }

    memoryIndex = clamp(memoryIndex, 0, memoryItems.length - 1);
    const current = memoryItems[memoryIndex];
    slide.src = current.dataUrl;
    caption.textContent = current.name || "Family memory";
    counter.textContent = `${memoryIndex + 1} / ${memoryItems.length}`;
    empty.classList.remove("is-visible");

    memoryItems.forEach((item, index) => {
      const button = document.createElement("button");
      button.className = "gallery-button";
      button.classList.toggle("is-active", index === memoryIndex);
      button.type = "button";
      button.dataset.memoryIndex = String(index);
      button.setAttribute("aria-label", `Show ${item.name || "picture"}`);
      button.innerHTML = `<img src="${item.dataUrl}" alt="">`;
      gallery.append(button);
    });
    renderHome();
  }

  function renderTasks() {
    renderTaskList("daily");
    renderTaskList("monthly");
    renderTaskList("yearly");
    renderHome();
  }

  function renderTaskList(cadence) {
    const list = document.getElementById(`${cadence}Tasks`);
    list.replaceChildren();
    state.tasks[cadence].forEach((task) => {
      const item = document.createElement("li");
      item.className = "task-item";
      item.classList.toggle("is-done", task.done);
      item.innerHTML = `
        <input type="checkbox" ${task.done ? "checked" : ""} data-task-id="${task.id}" data-cadence="${cadence}" aria-label="Mark ${escapeHtml(task.text)} complete">
        <span>${escapeHtml(task.text)}</span>
        <button class="remove-button" type="button" aria-label="Remove task" data-delete-task="${task.id}" data-cadence="${cadence}">&times;</button>
      `;
      list.append(item);
    });
    renderHome();
  }

  function renderHome() {
    const balanceEl = document.getElementById("homeBalance");
    if (!balanceEl) return;

    const month = document.getElementById("budgetMonth")?.value || toDateKey(new Date()).slice(0, 7);
    const monthItems = state.transactions.filter((item) => item.date.startsWith(month));
    const income = monthItems.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expenses = monthItems.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
    const balance = income - expenses;
    const limit = Number(state.budgetLimit || 0);

    balanceEl.textContent = currency.format(balance);
    document.getElementById("homeBudgetNote").textContent = limit
      ? `${currency.format(Math.max(0, limit - expenses))} left in the spending plan.`
      : "No budget limit saved yet.";

    const today = toDateKey(new Date());
    const nextEvent = state.events
      .filter((item) => item.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    document.getElementById("homeNextEvent").textContent = nextEvent ? nextEvent.title : "No events";
    document.getElementById("homeNextEventDate").textContent = nextEvent
      ? shortDate.format(parseLocalDate(nextEvent.date))
      : "Add something fun to look forward to.";

    const allTasks = [...state.tasks.daily, ...state.tasks.monthly, ...state.tasks.yearly];
    const doneTasks = allTasks.filter((item) => item.done).length;
    const taskProgress = allTasks.length ? Math.round((doneTasks / allTasks.length) * 100) : 0;
    document.getElementById("homeTaskProgress").textContent = `${taskProgress}%`;
    document.getElementById("homeTaskNote").textContent = `${doneTasks} of ${allTasks.length} checklist items complete.`;

    const list = document.getElementById("homeGoalList");
    const empty = document.getElementById("emptyHomeGoals");
    list.replaceChildren();
    empty.classList.toggle("is-visible", state.goals.length === 0);
    state.goals.slice(0, 3).forEach((goal) => {
      const progress = goal.target ? Math.min(100, Math.round((goal.current / goal.target) * 100)) : 0;
      const item = document.createElement("article");
      item.className = "home-goal-item";
      item.innerHTML = `
        <div class="goal-title-row">
          <strong>${escapeHtml(goal.title)}</strong>
          <span>${progress}%</span>
        </div>
        <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${progress}%"></div></div>
      `;
      list.append(item);
    });
  }

  function renderGoals() {
    const list = document.getElementById("goalList");
    const empty = document.getElementById("emptyGoals");
    list.replaceChildren();
    empty.classList.toggle("is-visible", state.goals.length === 0);

    state.goals.forEach((goal) => {
      const progress = goal.target ? Math.min(100, Math.round((goal.current / goal.target) * 100)) : 0;
      const item = document.createElement("article");
      item.className = "goal-item";
      item.innerHTML = `
        <div class="goal-main">
          <div class="goal-title-row">
            <strong>${escapeHtml(goal.title)}</strong>
            <span>${escapeHtml(goal.due ? shortDate.format(parseLocalDate(goal.due)) : "Open")}</span>
          </div>
          <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${progress}%"></div></div>
          <div class="progress-label"><span>${currency.format(goal.current)} of ${currency.format(goal.target)}</span><strong>${progress}%</strong></div>
        </div>
        <label class="goal-update">
          <span>Current</span>
          <input type="number" min="0" step="1" value="${goal.current}" data-goal-current="${goal.id}">
        </label>
        <button class="remove-button" type="button" aria-label="Remove goal" data-delete-goal="${goal.id}">&times;</button>
      `;
      list.append(item);
    });
  }

  async function loadMemories() {
    memoryItems = await getMemories();
    memoryItems.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    renderMemories();
  }

  function shiftMemory(delta) {
    if (!memoryItems.length) return;
    memoryIndex = (memoryIndex + delta + memoryItems.length) % memoryItems.length;
    renderMemories();
  }

  function toggleSlideshow() {
    const button = document.getElementById("playMemory");
    if (slideTimer) {
      clearInterval(slideTimer);
      slideTimer = null;
      button.textContent = "Play";
      return;
    }
    if (!memoryItems.length) return;
    slideTimer = setInterval(() => shiftMemory(1), 3500);
    button.textContent = "Pause";
  }

  function deleteEventFromButton(event) {
    const button = event.target.closest("[data-delete-event]");
    if (!button) return;
    state.events = state.events.filter((item) => item.id !== button.dataset.deleteEvent);
    saveState();
    renderCalendar();
  }

  function appendCell(row, text) {
    const cell = document.createElement("td");
    cell.textContent = text;
    row.append(cell);
    return cell;
  }

  function loadState() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return normalizeState(stored);
    } catch {
      return structuredCloneSafe(defaults);
    }
  }

  function normalizeState(stored) {
    const fresh = structuredCloneSafe(defaults);
    if (!stored || typeof stored !== "object") return fresh;
    return {
      budgetLimit: Number(stored.budgetLimit || 0),
      transactions: Array.isArray(stored.transactions) ? stored.transactions : [],
      events: Array.isArray(stored.events) ? stored.events : [],
      tasks: {
        daily: Array.isArray(stored.tasks?.daily) ? stored.tasks.daily : fresh.tasks.daily,
        monthly: Array.isArray(stored.tasks?.monthly) ? stored.tasks.monthly : fresh.tasks.monthly,
        yearly: Array.isArray(stored.tasks?.yearly) ? stored.tasks.yearly : fresh.tasks.yearly
      },
      goals: Array.isArray(stored.goals) ? stored.goals : []
    };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function makeTask(text) {
    return {
      id: createId(),
      text,
      done: false,
      createdAt: new Date().toISOString()
    };
  }

  function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function startOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseLocalDate(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function titleCase(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function openMemoryDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const request = indexedDB.open(MEMORY_DB, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MEMORY_STORE)) {
          db.createObjectStore(MEMORY_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function withMemoryStore(mode, callback) {
    const db = await openMemoryDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(MEMORY_STORE, mode);
      const store = tx.objectStore(MEMORY_STORE);
      const result = callback(store);
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  }

  async function getMemories() {
    try {
      return await withMemoryStore("readonly", (store) => {
        return new Promise((resolve, reject) => {
          const request = store.getAll();
          request.onsuccess = () => resolve(request.result || []);
          request.onerror = () => reject(request.error);
        });
      });
    } catch {
      return readFallbackMemories();
    }
  }

  async function addMemory(record) {
    try {
      await withMemoryStore("readwrite", (store) => store.put(record));
    } catch {
      const items = readFallbackMemories();
      items.push(record);
      localStorage.setItem(MEMORY_FALLBACK_KEY, JSON.stringify(items));
    }
  }

  async function removeMemory(id) {
    try {
      await withMemoryStore("readwrite", (store) => store.delete(id));
    } catch {
      const items = readFallbackMemories().filter((item) => item.id !== id);
      localStorage.setItem(MEMORY_FALLBACK_KEY, JSON.stringify(items));
    }
  }

  function readFallbackMemories() {
    try {
      return JSON.parse(localStorage.getItem(MEMORY_FALLBACK_KEY)) || [];
    } catch {
      return [];
    }
  }

  function structuredCloneSafe(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function safeColor(value) {
    return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? value : "#217975";
  }

  function registerMobileApp() {
    if (!("serviceWorker" in navigator)) return;
    if (!["http:", "https:"].includes(window.location.protocol)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
})();

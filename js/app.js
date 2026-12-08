const SUPABASE_URL = "https://pmkzusqvbgpeldaqkkmh.supabase.co";
const SUPABASE_KEY = "sb_publishable_1T_3dHZ1tfiZiXbeQi7zSQ_v2WYS2po";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ====== إعدادات الدفع والدعم الفني ======
const PAYMENT_CONFIG = {
  cliqAlias: "sahoxx",              // الاسم المستعار لمحفظة زين كاش على CliQ
  supportWhatsapp: "962786122252"   // رقم الدعم الفني واتساب
};
// ========================================

let currentUser = null;
let profileChannel = null;
let playedIds = new Set(JSON.parse(localStorage.getItem("sahra_played_ids")) || []);
let allSections = [];
let selectedCategories = [];

let gameState = {
  name: "",
  t1: { name: "الفريق الأول", score: 0 },
  t2: { name: "الفريق الثاني", score: 0 },
  doubleActive: false,
  rerollActive: false,
  currentTile: null,
  currentQuestion: null,
  categoryPools: {}
};

window.onload = async () => {
  await restoreSession();
  await loadCategoriesIndex();
};

document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "visible" && currentUser) {
    const prevCredits = currentUser.credits;
    await fetchUserProfile(currentUser.id);
    updateUserUI();
    if (currentUser && currentUser.credits > prevCredits) {
      onCreditsIncreased(currentUser.credits);
    }
  }
});

function showToast(message) {
  const toast = document.getElementById("toast-banner");
  if (!toast) return;
  toast.textContent = message;
  toast.style.display = "block";
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.style.display = "none";
  }, 5000);
}

function onCreditsIncreased(newBalance) {
  const storeModal = document.getElementById("store-modal");
  if (storeModal && !storeModal.classList.contains("hidden")) {
    storeModal.classList.add("hidden");
  }
  showToast(`تم شحن رصيدك بنجاح! رصيدك الحالي: ${newBalance} ألعاب`);
}

function subscribeToProfileUpdates(userId) {
  if (profileChannel) {
    sb.removeChannel(profileChannel);
    profileChannel = null;
  }

  profileChannel = sb
    .channel(`profile-live-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "profiles",
        filter: `id=eq.${userId}`
      },
      (payload) => {
        if (payload.new) {
          const prevCredits = currentUser ? currentUser.credits : 0;
          currentUser = payload.new;
          updateUserUI();
          if (currentUser.credits > prevCredits) {
            onCreditsIncreased(currentUser.credits);
          }
        }
      }
    )
    .subscribe();
}

async function restoreSession() {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session && session.user) {
      await fetchUserProfile(session.user.id);
      if (currentUser) {
        subscribeToProfileUpdates(currentUser.id);
      }
    }
  } catch (e) {
    console.error("Session restore error:", e);
  }
  updateUserUI();
}

async function fetchUserProfile(userId) {
  const { data, error } = await sb
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (!error && data) {
    currentUser = data;
  }
}

function goHome() {
  if (document.getElementById("screen-board").classList.contains("active")) return;
  switchScreen("screen-welcome");
}

function updateUserUI() {
  const loginBtn = document.getElementById("btn-login");
  const logoutBtn = document.getElementById("btn-logout");
  const storeBtn = document.getElementById("btn-store");
  const ownerBtn = document.getElementById("btn-owner-panel");
  const badge = document.getElementById("credits-badge");
  const emailLabel = document.getElementById("user-email-label");
  const launchBtn = document.getElementById("btn-launch-game");

  if (currentUser) {
    loginBtn.classList.add("hidden");
    logoutBtn.classList.remove("hidden");
    storeBtn.classList.remove("hidden");
    badge.classList.remove("hidden");
    emailLabel.classList.remove("hidden");

    if (currentUser.is_owner) {
      ownerBtn.classList.remove("hidden");
    } else {
      ownerBtn.classList.add("hidden");
    }

    const roleTag = currentUser.is_owner ? " (المالك)" : "";
    emailLabel.textContent = `@${currentUser.username}${roleTag}`;
    document.getElementById("credits-count").textContent = currentUser.is_owner ? "∞" : currentUser.credits;

    if (launchBtn) {
      launchBtn.textContent = currentUser.is_owner
        ? "انطلق للجولة (حساب المالك)"
        : "انطلق للجولة (يخصم 1 رصيد)";
    }
  } else {
    loginBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
    storeBtn.classList.add("hidden");
    ownerBtn.classList.add("hidden");
    badge.classList.add("hidden");
    emailLabel.classList.add("hidden");
  }
}

function handleStartClick() {
  if (!currentUser) {
    openAuthModal();
    return;
  }
  switchScreen("screen-setup");
}

function openAuthModal() {
  clearAuthError();
  document.getElementById("auth-modal").classList.remove("hidden");
}

function openStoreModal() {
  document.getElementById("payment-details-box").classList.add("hidden");
  document.getElementById("store-modal").classList.remove("hidden");
}

function openOwnerModal() {
  if (!currentUser || !currentUser.is_owner) return;
  document.getElementById("owner-target-username").value = "";
  document.getElementById("owner-modal").classList.remove("hidden");
}

function closeModals() {
  const qBody = document.getElementById("q-body");
  if (qBody) {
    qBody.querySelectorAll("audio").forEach(el => {
      el.pause();
      el.src = "";
    });
  }
  document.querySelectorAll(".modal").forEach(m => m.classList.add("hidden"));
}

function switchAuthTab(tab) {
  clearAuthError();
  const loginBox = document.getElementById("form-login-box");
  const regBox = document.getElementById("form-register-box");
  const loginTabBtn = document.getElementById("tab-login-btn");
  const regTabBtn = document.getElementById("tab-register-btn");

  if (tab === "login") {
    loginBox.classList.remove("hidden");
    regBox.classList.add("hidden");
    loginTabBtn.className = "btn btn-primary";
    regTabBtn.className = "btn btn-outline";
  } else {
    loginBox.classList.add("hidden");
    regBox.classList.remove("hidden");
    loginTabBtn.className = "btn btn-outline";
    regTabBtn.className = "btn btn-primary";
  }
}

function showAuthError(msg) {
  const el = document.getElementById("auth-error-msg");
  el.textContent = msg;
  el.style.display = "block";
}

function clearAuthError() {
  const el = document.getElementById("auth-error-msg");
  if (el) {
    el.textContent = "";
    el.style.display = "none";
  }
}

function normalizePhone(raw) {
  return raw.replace(/\D/g, "").replace(/^0+/, "");
}

async function registerUser() {
  clearAuthError();
  const username = document.getElementById("reg-username").value.trim().toLowerCase();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const countryCode = document.getElementById("reg-country-code").value;
  const phone = normalizePhone(document.getElementById("reg-phone").value.trim());
  const password = document.getElementById("reg-password").value;

  if (!/^[a-z0-9_\u0600-\u06FF]{3,20}$/.test(username)) {
    showAuthError("اسم المستخدم يجب أن يكون 3 إلى 20 حرفاً (حروف أو أرقام أو _ فقط).");
    return;
  }
  if (!email || !email.includes("@")) {
    showAuthError("يرجى إدخال بريد إلكتروني صحيح.");
    return;
  }
  if (!phone || phone.length < 7) {
    showAuthError("يرجى إدخال رقم هاتف صحيح.");
    return;
  }
  if (!password || password.length < 6) {
    showAuthError("كلمة السر يجب أن تكون 6 أحرف أو أكثر.");
    return;
  }

  const btn = document.getElementById("btn-submit-register");
  btn.disabled = true;
  btn.textContent = "جاري إنشاء الحساب...";

  try {
    const { data: existing, error: checkErr } = await sb
      .from("profiles")
      .select("username, email, country_code, phone_number")
      .or(`username.eq."${username}",email.eq."${email}",and(country_code.eq."${countryCode}",phone_number.eq."${phone}")`);

    if (!checkErr && existing && existing.length > 0) {
      const dup = existing[0];
      if (dup.username === username) {
        showAuthError("اسم المستخدم محجوز مسبقاً، اختر اسماً آخر.");
      } else if (dup.email === email) {
        showAuthError("هذا البريد الإلكتروني مسجل مسبقاً.");
      } else {
        showAuthError("رقم الهاتف هذا مرتبط بحساب آخر بالفعل.");
      }
      return;
    }

    const { data: authData, error: signUpErr } = await sb.auth.signUp({
      email,
      password
    });

    if (signUpErr || !authData.user) {
      const msg = signUpErr ? signUpErr.message : "";
      if (msg.toLowerCase().includes("already registered")) {
        showAuthError("هذا البريد الإلكتروني مسجل مسبقاً.");
      } else {
        showAuthError(msg || "فشل إنشاء الحساب.");
      }
      return;
    }

    const { data: profileData, error: profErr } = await sb
      .from("profiles")
      .insert([{
        id: authData.user.id,
        username,
        email,
        country_code: countryCode,
        phone_number: phone,
        credits: 2,
        is_owner: false
      }])
      .select()
      .single();

    if (profErr) {
      if (profErr.code === "23505") {
        showAuthError("اسم المستخدم أو البريد الإلكتروني أو رقم الهاتف مستخدم مسبقاً.");
      } else {
        showAuthError("تعذر حفظ بيانات الحساب: " + profErr.message);
      }
      return;
    }

    currentUser = profileData;
    subscribeToProfileUpdates(currentUser.id);
    updateUserUI();
    closeModals();
    switchScreen("screen-setup");
  } finally {
    btn.disabled = false;
    btn.textContent = "إنشاء الحساب (+2 ألعاب مجانية)";
  }
}

async function loginUser() {
  clearAuthError();
  const identifier = document.getElementById("login-identifier").value.trim().toLowerCase();
  const password = document.getElementById("login-password").value;

  if (!identifier || !password) {
    showAuthError("يرجى إدخال البريد الإلكتروني أو اسم المستخدم وكلمة السر.");
    return;
  }

  const btn = document.getElementById("btn-submit-login");
  btn.disabled = true;
  btn.textContent = "جاري الدخول...";

  try {
    let loginEmail = identifier;

    if (!identifier.includes("@")) {
      const { data: prof, error: lookupErr } = await sb
        .from("profiles")
        .select("email")
        .eq("username", identifier)
        .maybeSingle();

      if (lookupErr) {
        showAuthError("يرجى تسجيل الدخول باستخدام البريد الإلكتروني.");
        return;
      }
      if (!prof) {
        showAuthError("اسم المستخدم غير موجود.");
        return;
      }
      loginEmail = prof.email;
    }

    const { data: authData, error: signInErr } = await sb.auth.signInWithPassword({
      email: loginEmail,
      password
    });

    if (signInErr || !authData.user) {
      showAuthError("بيانات الدخول غير صحيحة.");
      return;
    }

    await fetchUserProfile(authData.user.id);
    if (!currentUser) {
      showAuthError("تعذر تحميل بيانات الحساب.");
      return;
    }

    subscribeToProfileUpdates(currentUser.id);
    updateUserUI();
    closeModals();
    switchScreen("screen-setup");
  } finally {
    btn.disabled = false;
    btn.textContent = "دخول";
  }
}

async function logoutUser() {
  if (profileChannel) {
    sb.removeChannel(profileChannel);
    profileChannel = null;
  }
  await sb.auth.signOut();
  currentUser = null;
  updateUserUI();
  switchScreen("screen-welcome");
}

function selectPackage(games, priceJOD) {
  if (!currentUser) return;
  const box = document.getElementById("payment-details-box");
  box.classList.remove("hidden");

  document.getElementById("selected-pkg-title").textContent = `تفاصيل الدفع: باقة ${games} ${games === 1 ? "لعبة" : "ألعاب"} (${priceJOD.toFixed(2)} دينار أردني)`;
  document.getElementById("pay-cliq-display").textContent = PAYMENT_CONFIG.cliqAlias;
  document.getElementById("pay-user-note").textContent = `@${currentUser.username}`;

  const cleanWa = PAYMENT_CONFIG.supportWhatsapp.replace(/\D/g, "");
  const msg = encodeURIComponent(
    `مرحباً الدعم الفني لـ سَهرة،\nقمت بتحويل مبلغ ${priceJOD.toFixed(2)} دينار أردني عبر CliQ محفظة زين كاش (${PAYMENT_CONFIG.cliqAlias}) لشحن باقة (${games} ألعاب).\nاسم المستخدم: @${currentUser.username}\nالبريد: ${currentUser.email}`
  );
  document.getElementById("btn-whatsapp-confirm").href = `https://wa.me/${cleanWa}?text=${msg}`;
}

function copyPaymentInfo() {
  const val = PAYMENT_CONFIG.cliqAlias;
  navigator.clipboard.writeText(val).then(() => {
    showToast(`تم نسخ الاسم المستعار لمحفظة زين كاش: ${val}`);
  });
}

async function adminAddCredits() {
  if (!currentUser || !currentUser.is_owner) return;
  const targetUsername = document.getElementById("owner-target-username").value.trim().replace(/^@/, "").toLowerCase();
  const addAmount = parseInt(document.getElementById("owner-credits-amount").value, 10);

  if (!targetUsername) {
    alert("يرجى إدخال اسم المستخدم للاعب.");
    return;
  }

  const btn = document.getElementById("btn-owner-submit");
  btn.disabled = true;
  btn.textContent = "جاري الشحن...";

  try {
    const { data: newBalance, error } = await sb.rpc("owner_add_credits", {
      target_username: targetUsername,
      add_amount: addAmount
    });

    if (error) {
      alert("تعذر الشحن: " + error.message);
      return;
    }

    alert(`تم شحن +${addAmount} ألعاب لحساب (@${targetUsername}) بنجاح!\nرصيده الجديد: ${newBalance} ألعاب (سيظهر عنده تلقائياً دون تحديث).`);
    closeModals();
  } finally {
    btn.disabled = false;
    btn.textContent = "شحن الرصيد الآن";
  }
}

function switchScreen(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

async function loadCategoriesIndex() {
  try {
    const res = await fetch("data/categories.json");
    if (!res.ok) throw new Error("not found");
    allSections = await res.json();
    renderOpenCategories();
  } catch (e) {
    document.getElementById("open-sections-container").innerHTML =
      `<p style="color:#FACC15;text-align:center;">يرجى تشغيل سكربت البايثون أولاً لإنشاء ملف الفئات ثم تحديث الصفحة.</p>`;
  }
}

function renderOpenCategories() {
  const container = document.getElementById("open-sections-container");
  const jumpBar = document.getElementById("quick-jump-bar");
  container.innerHTML = "";
  jumpBar.innerHTML = "";

  allSections.forEach((sec, idx) => {
    const secId = `sec-${idx}`;
    const chip = document.createElement("button");
    chip.className = "jump-chip";
    chip.textContent = sec.section;
    chip.onclick = () => document.getElementById(secId).scrollIntoView({ behavior: "smooth" });
    jumpBar.appendChild(chip);

    const block = document.createElement("div");
    block.className = "section-block";
    block.id = secId;
    block.innerHTML = `<h3 class="section-title">${sec.section}</h3>`;

    const grid = document.createElement("div");
    grid.className = "cat-grid";

    sec.categories.forEach(cat => {
      const card = document.createElement("div");
      card.className = "cat-card";
      card.dataset.id = cat.id;
      card.dataset.title = cat.title;
      card.textContent = cat.title;
      card.onclick = () => toggleCategory(cat, card);
      grid.appendChild(card);
    });

    block.appendChild(grid);
    container.appendChild(block);
  });
}

function toggleCategory(cat, cardEl) {
  const idx = selectedCategories.findIndex(c => c.id === cat.id);
  if (idx > -1) {
    selectedCategories.splice(idx, 1);
    cardEl.classList.remove("selected");
  } else {
    if (selectedCategories.length >= 6) {
      alert("الحد الأقصى للجولة الواحدة هو 6 فئات فقط!");
      return;
    }
    selectedCategories.push(cat);
    cardEl.classList.add("selected");
  }
  updateSelectionUI();
}

function clearSelection() {
  selectedCategories = [];
  document.querySelectorAll(".cat-card.selected").forEach(el => el.classList.remove("selected"));
  updateSelectionUI();
}

function pickRandomSix() {
  clearSelection();
  const flat = allSections.flatMap(s => s.categories);
  const shuffled = flat.sort(() => Math.random() - 0.5).slice(0, 6);
  shuffled.forEach(cat => {
    selectedCategories.push(cat);
    const el = document.querySelector(`.cat-card[data-id="${cat.id}"]`);
    if (el) el.classList.add("selected");
  });
  updateSelectionUI();
}

function updateSelectionUI() {
  document.getElementById("selected-count").textContent = selectedCategories.length;
  document.getElementById("btn-launch-game").disabled = selectedCategories.length !== 6;
}

function filterCategories() {
  const q = document.getElementById("search-categories").value.trim().toLowerCase();
  document.querySelectorAll(".cat-card").forEach(card => {
    const match = card.dataset.title.toLowerCase().includes(q);
    card.style.display = match ? "block" : "none";
  });
}

function pickQuestionsForBoard(questionsList) {
  const fresh = questionsList.filter(q => !playedIds.has(q.id));
  const source = fresh.length >= 6 ? fresh : questionsList;

  const getByPts = (pts) => {
    const pool = source.filter(q => q.pts === pts).sort(() => Math.random() - 0.5);
    return pool.slice(0, 2);
  };

  let picked = [...getByPts(200), ...getByPts(400), ...getByPts(600)];
  if (picked.length < 6) {
    const remaining = source.filter(q => !picked.includes(q)).sort(() => Math.random() - 0.5);
    picked = [...picked, ...remaining.slice(0, 6 - picked.length)];
  }
  return picked.slice(0, 6);
}

async function launchGame() {
  if (!currentUser) {
    openAuthModal();
    return;
  }

  if (selectedCategories.length !== 6) {
    alert("يجب اختيار 6 فئات بالضبط لبدء الجولة (لا أكثر ولا أقل).");
    return;
  }

  await fetchUserProfile(currentUser.id);
  updateUserUI();

  if (!currentUser.is_owner && currentUser.credits < 1) {
    alert("رصيدك نفد! يرجى شحن باقة ألعاب للمتابعة.");
    openStoreModal();
    return;
  }

  const loadedData = {};
  for (const cat of selectedCategories) {
    try {
      const res = await fetch(`data/categories/${cat.id}.json`);
      const json = await res.json();
      if (!json.questions || json.questions.length < 6) {
        alert(`فئة "${cat.title}" لا تزال قيد التوليد في بايثون (تحتاج 6 أسئلة على الأقل). اختر فئة أخرى مكتملة.`);
        return;
      }
      loadedData[cat.id] = json.questions;
    } catch (e) {
      alert(`تعذر تحميل فئة "${cat.title}". تأكد من تشغيل بايثون.`);
      return;
    }
  }

  if (!currentUser.is_owner) {
    const newCredits = currentUser.credits - 1;
    const { data: updated, error: deductErr } = await sb
      .from("profiles")
      .update({ credits: newCredits })
      .eq("id", currentUser.id)
      .select()
      .single();

    if (deductErr || !updated) {
      alert("حدث خطأ أثناء التحقق من الرصيد. يرجى المحاولة مرة أخرى.");
      return;
    }
    currentUser = updated;
    updateUserUI();
  }

  gameState.name = document.getElementById("input-game-name").value.trim() || "سَهرة";
  gameState.t1.name = document.getElementById("input-team1").value.trim() || "الفريق الأول";
  gameState.t2.name = document.getElementById("input-team2").value.trim() || "الفريق الثاني";
  gameState.t1.score = 0;
  gameState.t2.score = 0;
  gameState.doubleActive = false;
  gameState.rerollActive = false;
  gameState.categoryPools = loadedData;

  document.getElementById("session-display-name").textContent = gameState.name;
  document.getElementById("t1-display-name").textContent = gameState.t1.name;
  document.getElementById("t2-display-name").textContent = gameState.t2.name;
  document.getElementById("award-t1-name").textContent = gameState.t1.name;
  document.getElementById("award-t2-name").textContent = gameState.t2.name;
  document.querySelectorAll(".lifeline-btn").forEach(b => b.classList.remove("used"));
  updateScoresUI();

  const board = document.getElementById("board-grid");
  board.innerHTML = "";
  const pointSlots = [200, 200, 400, 400, 600, 600];

  selectedCategories.forEach(cat => {
    const col = document.createElement("div");
    col.className = "board-col";
    col.innerHTML = `<div class="col-header">${cat.title}</div>`;

    const chosenSix = pickQuestionsForBoard(loadedData[cat.id]);
    chosenSix.forEach((qItem, idx) => {
      const displayPts = pointSlots[idx] || qItem.pts || 200;
      const qObj = { ...qItem, pts: displayPts };
      const btn = document.createElement("button");
      btn.className = "tile-btn";
      btn.textContent = displayPts;
      btn.onclick = () => openQuestion(cat, qObj, btn);
      col.appendChild(btn);
    });

    board.appendChild(col);
  });

  switchScreen("screen-board");
}

function openQuestion(cat, qItem, tileBtn) {
  let activeQ = qItem;

  if (gameState.rerollActive) {
    const pool = gameState.categoryPools[cat.id] || [];
    const alt = pool.find(q => q.id !== qItem.id && !playedIds.has(q.id) && q.pts === qItem.pts)
             || pool.find(q => q.id !== qItem.id);
    if (alt) {
      activeQ = { ...alt, pts: qItem.pts };
    }
    gameState.rerollActive = false;
    document.getElementById("active-reroll-badge").classList.add("hidden");
  }

  if (activeQ.id) {
    playedIds.add(activeQ.id);
    localStorage.setItem("sahra_played_ids", JSON.stringify([...playedIds]));
  }

  gameState.currentTile = tileBtn;
  gameState.currentQuestion = activeQ;

  document.getElementById("q-cat-label").textContent = cat.title;
  const effectivePts = gameState.doubleActive ? activeQ.pts * 2 : activeQ.pts;
  document.getElementById("q-points-label").textContent = `${effectivePts} نقطة`;

  const body = document.getElementById("q-body");
  const qrWrapper = document.getElementById("qr-wrapper");
  const qrBox = document.getElementById("qr-container");
  qrBox.innerHTML = "";
  qrWrapper.classList.add("hidden");

  if (activeQ.type === "horoof") {
    body.innerHTML = `<div style="font-size:2.6rem;color:#FACC15;font-weight:900;margin-bottom:10px;">يبدأ بحرف (${activeQ.letter})</div><p>${activeQ.q}</p>`;
  } else if (activeQ.type === "order") {
    const shuffled = [...(activeQ.items || [])].sort(() => Math.random() - 0.5);
    body.innerHTML = `<p>${activeQ.q}</p><div class="order-cards">${shuffled.map(i => `<span class="order-chip" onclick="this.classList.toggle('picked')">${i}</span>`).join("")}</div>`;
  } else if (activeQ.type === "guess") {
    body.innerHTML = `<p>خمن الإجابة من التلميحات التالية:</p><ul class="hints-list">${(activeQ.hints || []).map(h => `<li>${h}</li>`).join("")}</ul>`;
  } else if (activeQ.type === "qr") {
    body.innerHTML = `<p>امسح الباركود بكاميرا الموبايل لبدء التمثيل الصامت (الوقت: دقيقتان)</p>`;
    qrWrapper.classList.remove("hidden");
    const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ word: activeQ.word, cat: activeQ.cat || cat.title }))));
    const url = new URL(`qr-view.html?d=${payload}`, window.location.href).href;
    document.getElementById("qr-preview-link").href = url;
    new QRCode(qrBox, { text: url, width: 210, height: 210 });
  } else if (activeQ.type === "audio" && activeQ.audio_url) {
    body.innerHTML = `
      <div style="background:#1e293b;padding:16px;border-radius:12px;margin:0 auto 14px;max-width:440px;border:1px solid #334155;">
        <div style="color:#FACC15;font-weight:bold;margin-bottom:10px;">استمع للمقطع الصوتي:</div>
        <audio id="active-q-audio" controls preload="auto" src="${activeQ.audio_url}" style="width:100%;margin-bottom:10px;"></audio>
        <button type="button" class="btn btn-outline btn-sm" onclick="const a=document.getElementById('active-q-audio');a.currentTime=0;a.play();">إعادة المقطع من البداية</button>
      </div>
      <p>${activeQ.q}</p>`;
  } else if ((activeQ.type === "image" || activeQ.type === "bw_image") && activeQ.img_url) {
    const bwClass = activeQ.type === "bw_image" ? "q-img grayscale-goal" : "q-img";
    body.innerHTML = `<img id="active-q-img" src="${activeQ.img_url}" class="${bwClass}" alt="صورة السؤال" /><p>${activeQ.q}</p>`;
  } else {
    body.innerHTML = `<p>${activeQ.q}</p>`;
  }

  document.getElementById("q-answer-box").classList.add("hidden");
  document.getElementById("btn-reveal-answer").classList.remove("hidden");
  document.getElementById("award-buttons").classList.add("hidden");
  document.getElementById("question-modal").classList.remove("hidden");
}

function revealAnswer() {
  const qItem = gameState.currentQuestion;
  const imgEl = document.getElementById("active-q-img");
  if (imgEl) imgEl.classList.remove("grayscale-goal");

  const audioEl = document.getElementById("active-q-audio");
  if (audioEl) audioEl.pause();

  document.getElementById("q-answer-text").textContent = qItem.a;
  document.getElementById("q-explanation-text").textContent = qItem.exp || "";
  document.getElementById("q-answer-box").classList.remove("hidden");
  document.getElementById("btn-reveal-answer").classList.add("hidden");
  document.getElementById("award-buttons").classList.remove("hidden");
}

function awardPoints(teamNum) {
  const basePts = gameState.currentQuestion.pts;
  const finalPts = gameState.doubleActive ? basePts * 2 : basePts;

  if (teamNum === 1) gameState.t1.score += finalPts;
  if (teamNum === 2) gameState.t2.score += finalPts;

  gameState.doubleActive = false;
  document.getElementById("active-double-badge").classList.add("hidden");

  if (gameState.currentTile) gameState.currentTile.classList.add("used");
  updateScoresUI();
  closeModals();
}

function adjustScore(teamNum, delta) {
  if (teamNum === 1) gameState.t1.score += delta;
  if (teamNum === 2) gameState.t2.score += delta;
  updateScoresUI();
}

function updateScoresUI() {
  document.getElementById("t1-score").textContent = gameState.t1.score;
  document.getElementById("t2-score").textContent = gameState.t2.score;
}

function useLifeline(teamNum, type, btnEl) {
  btnEl.classList.add("used");
  if (type === "double") {
    gameState.doubleActive = true;
    document.getElementById("active-double-badge").classList.remove("hidden");
  } else if (type === "reroll") {
    gameState.rerollActive = true;
    document.getElementById("active-reroll-badge").classList.remove("hidden");
  } else if (type === "call") {
    alert(`تم تفعيل وسيلة "اتصال بصديق" لصالح ${teamNum === 1 ? gameState.t1.name : gameState.t2.name}!`);
  }
}

function endGameEarly() {
  if (confirm("هل تريد إنهاء الجولة الحالية والعودة لاختيار الفئات؟")) {
    switchScreen("screen-setup");
  }
}
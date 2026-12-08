/* =========================================================================
   auth.js - simulated User Management (login, register, logout, profile)

   There is no server, so accounts are stored in db.users (localStorage).
   Passwords are saved as a salted hash, never as plain text.
   The signed-in user's id is kept in localStorage ("Keep me signed in")
   or sessionStorage (only until the tab is closed).
   ========================================================================= */
"use strict";

const Auth = (() => {
  const SESSION_KEY = "leadmanager_session";
  let onLoginCallback = () => {};

  /* ---------- Session ---------- */
  function readSession() {
    try {
      return sessionStorage.getItem(SESSION_KEY) || storage.get(SESSION_KEY);
    } catch (e) {
      return storage.get(SESSION_KEY);
    }
  }
  function writeSession(userId, remember) {
    try { sessionStorage.setItem(SESSION_KEY, userId); } catch (e) { /* ignore */ }
    if (remember) storage.set(SESSION_KEY, userId);
  }
  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    storage.remove(SESSION_KEY);
  }

  // The user object of whoever is signed in (or null)
  function currentUser() {
    const id = Number(readSession());
    return db.users.find(u => u.id === id) || null;
  }

  /* ---------- Login ---------- */
  function login(email, password, remember) {
    const user = db.users.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.password !== hashPassword(password, user.salt)) {
      return { ok: false, error: "That email and password don't match an account." };
    }
    user.last_login = new Date().toISOString();
    saveData();
    writeSession(user.id, remember);
    return { ok: true, user };
  }

  /* ---------- Register ---------- */
  function register({ name, email, password, confirm, role }) {
    name = name.trim();
    email = email.trim().toLowerCase();
    if (name.length < 2) return { ok: false, error: "Please enter your full name." };
    if (!isEmail(email)) return { ok: false, error: "Please enter a valid email address." };
    if (password.length < 6) return { ok: false, error: "Password must be at least 6 characters." };
    if (password !== confirm) return { ok: false, error: "The two passwords don't match." };
    if (db.users.some(u => u.email.toLowerCase() === email)) {
      return { ok: false, error: "An account with this email already exists. Try signing in." };
    }
    const salt = makeSalt();
    const user = {
      id: nextId(db.users), name, email, role, phone: "", city: "", target: 500000,
      salt, password: hashPassword(password, salt), joined: todayISO()
    };
    db.users.push(user);
    saveData();
    writeSession(user.id, true);
    return { ok: true, user };
  }

  // Sign out: forget the session and go back to the login screen
  function logout() {
    clearSession();
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { location.hash = ""; }
    $("#loginForm").reset();
    $("#loginError").textContent = "";
    $("#app").classList.add("hidden");
    $("#authScreen").classList.remove("hidden");
    window.scrollTo({ top: 0 });
  }

  /* ---------- Profile ---------- */
  function updateProfile(changes) {
    const user = currentUser();
    Object.assign(user, changes);
    saveData();
    return user;
  }
  function changePassword(oldPw, newPw, confirm) {
    const user = currentUser();
    if (user.password !== hashPassword(oldPw, user.salt)) return "Your current password is not correct.";
    if (newPw.length < 6) return "New password must be at least 6 characters.";
    if (newPw !== confirm) return "The new passwords don't match.";
    user.salt = makeSalt();
    user.password = hashPassword(newPw, user.salt);
    saveData();
    return "";
  }

  /* ---------- Login / register screen ---------- */
  function showApp() {
    $("#authScreen").classList.add("hidden");
    $("#app").classList.remove("hidden");
    onLoginCallback(currentUser());
  }

  function bindScreen() {
    // Switch between the "Sign in" and "Create account" tabs
    $$("[data-auth-tab]").forEach(tab => tab.addEventListener("click", () => {
      $$("[data-auth-tab]").forEach(t => t.classList.toggle("active", t === tab));
      $("#loginForm").classList.toggle("hidden", tab.dataset.authTab !== "login");
      $("#registerForm").classList.toggle("hidden", tab.dataset.authTab !== "register");
    }));

    // Show / hide password
    $$("[data-pw-toggle]").forEach(btn => btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.pwToggle);
      input.type = input.type === "password" ? "text" : "password";
      btn.innerHTML = `<i class="fa-regular ${input.type === "password" ? "fa-eye" : "fa-eye-slash"}"></i>`;
    }));

    // Fill a demo account
    $$("[data-demo]").forEach(btn => btn.addEventListener("click", () => {
      const [email, pw] = btn.dataset.demo.split("|");
      $("#loginEmail").value = email;
      $("#loginPassword").value = pw;
      $("#loginError").textContent = "";
    }));

    $("#loginForm").addEventListener("submit", e => {
      e.preventDefault();
      const email = $("#loginEmail").value;
      const password = $("#loginPassword").value;
      if (!email || !password) { $("#loginError").textContent = "Please enter your email and password."; return; }
      const res = login(email, password, $("#rememberMe").checked);
      if (!res.ok) { $("#loginError").textContent = res.error; return; }
      $("#loginError").textContent = "";
      showApp();
      toast(`Welcome back, ${res.user.name.split(" ")[0]}!`);
    });

    $("#registerForm").addEventListener("submit", e => {
      e.preventDefault();
      const res = register({
        name: $("#regName").value, email: $("#regEmail").value,
        password: $("#regPassword").value, confirm: $("#regConfirm").value, role: $("#regRole").value
      });
      if (!res.ok) { $("#registerError").textContent = res.error; return; }
      $("#registerError").textContent = "";
      showApp();
      toast(`Account created. Welcome, ${res.user.name.split(" ")[0]}!`);
    });
  }

  // Called once when the page loads
  function init(onLogin) {
    onLoginCallback = onLogin;
    bindScreen();
    if (currentUser()) showApp();
  }

  return { init, currentUser, logout, updateProfile, changePassword };
})();

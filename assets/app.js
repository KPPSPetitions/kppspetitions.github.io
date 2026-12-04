import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  increment,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCgYTVem2vt__HG82HDdjEIJfrLPHQiv2w",
  authDomain: "kppspetitions.firebaseapp.com",
  projectId: "kppspetitions",
  storageBucket: "kppspetitions.firebasestorage.app",
  messagingSenderId: "952474397476",
  appId: "1:952474397476:web:24dc1e27995db348b7a1b1"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// Remember admin login across visits
setPersistence(auth, browserLocalPersistence).catch(console.error);

export const TOPICS = [
  { slug: "sports", label: "Sports & PE", desc: "Equipment, teams & active play" },
  { slug: "curriculum", label: "Curriculum", desc: "Lessons, subjects & learning" },
  { slug: "playground", label: "Playground", desc: "Breaktimes, zones & games" },
  { slug: "lunches", label: "Lunches", desc: "Canteen menu & dining hall" },
  { slug: "clubs", label: "Clubs & Events", desc: "After-school & lunchtime clubs" },
  { slug: "eco", label: "Eco & Grounds", desc: "Recycling, wildlife & King's Park" }
];

function getDeviceVoterId() {
  let id = localStorage.getItem("kpps_voter_id");
  if (!id) {
    id = "kpps_" + crypto.randomUUID();
    localStorage.setItem("kpps_voter_id", id);
  }
  return id;
}

function getSignedLocalMap() {
  try {
    return JSON.parse(localStorage.getItem("kpps_signed_petitions") || "{}");
  } catch {
    return {};
  }
}

function markSignedLocal(petitionId) {
  const map = getSignedLocalMap();
  map[petitionId] = true;
  localStorage.setItem("kpps_signed_petitions", JSON.stringify(map));
}

function escapeHTML(str = "") {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function injectLayout(activeSlug = "") {
  const header = document.getElementById("site-header");
  if (header) {
    header.innerHTML = `
      <div class="nav-inner">
        <a href="/home" class="brand">
          KPPSPetitions <span>King's Park Primary School</span>
        </a>
        <nav class="nav-links">
          <a href="/home" class="${activeSlug === "home" ? "active" : ""}">Home</a>
          ${TOPICS.map(
            (t) => `<a href="/${t.slug}" class="${activeSlug === t.slug ? "active" : ""}">${t.label}</a>`
          ).join("")}
          <button class="btn btn-primary" id="open-create-btn">+ Start Petition</button>
        </nav>
      </div>
    `;
  }

  const footer = document.getElementById("site-footer");
  if (footer) {
    footer.innerHTML = `
      <p><strong>KPPSPetitions</strong> — Pupil Voice Platform for King's Park Primary School, 20 Croft Street, Dalkeith, EH22 3BA.</p>
      <p style="margin-top:0.35rem;">All petitions are reviewed by a moderator before going public. <a href="/debug">Admin</a></p>
    `;
  }

  const modalHost = document.createElement("div");
  modalHost.innerHTML = `
    <div class="modal-backdrop" id="create-modal">
      <div class="modal">
        <div class="modal-header">
          <h2>Start a New Petition</h2>
          <button class="close-btn" data-close="create-modal">&times;</button>
        </div>
        <div class="notice">
          Your petition will be checked by an Admin before appearing publicly on the site. Keep ideas respectful and constructive!
        </div>
        <form id="create-petition-form">
          <div class="form-group">
            <label for="p-title">Petition Title</label>
            <input type="text" id="p-title" required maxlength="90" placeholder="e.g., Add football goals to the upper playground" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="p-topic">Topic</label>
              <select id="p-topic" required>
                ${TOPICS.map(
                  (t) => `<option value="${t.slug}" ${t.slug === activeSlug ? "selected" : ""}>${t.label}</option>`
                ).join("")}
              </select>
            </div>
            <div class="form-group">
              <label for="p-goal">Signature Goal</label>
              <select id="p-goal">
                <option value="25">25 signatures</option>
                <option value="50" selected>50 signatures</option>
                <option value="100">100 signatures</option>
                <option value="200">200 signatures</option>
              </select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="p-author">Your First Name & Initial</label>
              <input type="text" id="p-author" required maxlength="40" placeholder="e.g., Jamie M." />
            </div>
            <div class="form-group">
              <label for="p-class">Your Class</label>
              <input type="text" id="p-class" required maxlength="15" placeholder="e.g., P6B" />
            </div>
          </div>
          <div class="form-group">
            <label for="p-desc">Why should we do this?</label>
            <textarea id="p-desc" rows="4" required maxlength="800" placeholder="Explain your idea and how it would make King's Park better..."></textarea>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;" id="create-submit-btn">Submit for Approval</button>
        </form>
      </div>
    </div>

    <div class="modal-backdrop" id="sign-modal">
      <div class="modal">
        <div class="modal-header">
          <h2>Sign Petition</h2>
          <button class="close-btn" data-close="sign-modal">&times;</button>
        </div>
        <p id="sign-petition-title" style="font-weight:600; margin-bottom:0.85rem;"></p>
        <form id="sign-petition-form">
          <input type="hidden" id="sign-petition-id" />
          <div class="form-group">
            <label for="s-name">Your Full Name</label>
            <input type="text" id="s-name" required maxlength="50" placeholder="e.g., Isla Campbell" />
          </div>
          <div class="form-group">
            <label for="s-class">Your Class</label>
            <input type="text" id="s-class" required maxlength="15" placeholder="e.g., P5A" />
          </div>
          <p style="font-size:0.8rem; color:var(--muted); margin-bottom:0.9rem;">
            One signature per person. Your name and class verify that you attend KPPS.
          </p>
          <button type="submit" class="btn btn-success" style="width:100%;" id="sign-submit-btn">Confirm Signature</button>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modalHost);

  document.getElementById("open-create-btn")?.addEventListener("click", () => {
    document.getElementById("create-modal").classList.add("open");
  });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.close).classList.remove("open");
    });
  });

  document.getElementById("create-petition-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("create-submit-btn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Submitting...";

    try {
      await addDoc(collection(db, "petitions"), {
        title: document.getElementById("p-title").value.trim(),
        topic: document.getElementById("p-topic").value,
        goal: Number(document.getElementById("p-goal").value),
        authorName: document.getElementById("p-author").value.trim(),
        authorClass: document.getElementById("p-class").value.trim().toUpperCase(),
        description: document.getElementById("p-desc").value.trim(),
        status: "pending",
        signatureCount: 0,
        recentSigners: [],
        createdAt: serverTimestamp()
      });

      e.target.reset();
      document.getElementById("create-modal").classList.remove("open");
      alert("Thanks! Your petition has been sent to the Admin for approval.");
    } catch (err) {
      console.error(err);
      alert("Could not submit petition. Please try again.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit for Approval";
    }
  });

  document.getElementById("sign-petition-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const petitionId = document.getElementById("sign-petition-id").value;
    const signerName = document.getElementById("s-name").value.trim();
    const signerClass = document.getElementById("s-class").value.trim().toUpperCase();
    const voterId = getDeviceVoterId();
    const personKey = `${signerName.toLowerCase()}_${signerClass.toLowerCase()}`;

    if (getSignedLocalMap()[petitionId]) {
      alert("You have already signed this petition on this device.");
      return;
    }

    const submitBtn = document.getElementById("sign-submit-btn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Checking...";

    try {
      const sigRef = collection(db, "petitions", petitionId, "signatures");

      const [deviceSnap, personSnap] = await Promise.all([
        getDocs(query(sigRef, where("voterId", "==", voterId))),
        getDocs(query(sigRef, where("personKey", "==", personKey)))
      ]);

      if (!deviceSnap.empty || !personSnap.empty) {
        markSignedLocal(petitionId);
        alert("Our records show you have already signed this petition!");
        document.getElementById("sign-modal").classList.remove("open");
        window.location.reload();
        return;
      }

      await addDoc(sigRef, {
        name: signerName,
        className: signerClass,
        voterId,
        personKey,
        signedAt: serverTimestamp()
      });

      const petitionRef = doc(db, "petitions", petitionId);
      await updateDoc(petitionRef, {
        signatureCount: increment(1),
        lastSigner: `${signerName} (${signerClass})`
      });

      markSignedLocal(petitionId);
      document.getElementById("sign-modal").classList.remove("open");
      alert("Thank you! Your signature has been counted.");
      window.location.reload();
    } catch (err) {
      console.error(err);
      alert("Error saving signature. Please try again.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Confirm Signature";
    }
  });
}

function initHeroScrollFade() {
  const heroImg = document.getElementById("hero-school-img");
  if (!heroImg) return;

  window.addEventListener(
    "scroll",
    () => {
      const scrollY = window.scrollY;
      const fadeEnd = 380;
      const progress = Math.min(Math.max(scrollY / fadeEnd, 0), 1);
      heroImg.style.opacity = String(0.92 * (1 - progress));
      heroImg.style.transform = `scale(${1 + progress * 0.06}) translateY(${scrollY * 0.18}px)`;
    },
    { passive: true }
  );
}

export async function initPetitionFeed({ topicSlug = null, containerId = "petition-list" } = {}) {
  injectLayout(topicSlug || "home");
  initHeroScrollFade();

  const container = document.getElementById(containerId);
  if (!container) return;

  let allPetitions = [];

  try {
    const q = topicSlug
      ? query(
          collection(db, "petitions"),
          where("status", "==", "approved"),
          where("topic", "==", topicSlug)
        )
      : query(collection(db, "petitions"), where("status", "==", "approved"));

    const snap = await getDocs(q);
    allPetitions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.error(err);
    container.innerHTML = `<div class="empty-state">Unable to load petitions yet. Please refresh in a moment.</div>`;
    return;
  }

  const searchInput = document.getElementById("search-input");
  const sortSelect = document.getElementById("sort-select");

  function render() {
    const term = (searchInput?.value || "").toLowerCase().trim();
    const sortBy = sortSelect?.value || "top";
    const signedMap = getSignedLocalMap();

    let filtered = allPetitions.filter(
      (p) =>
        p.title.toLowerCase().includes(term) ||
        p.description.toLowerCase().includes(term) ||
        (p.authorClass || "").toLowerCase().includes(term)
    );

    if (sortBy === "top") {
      filtered.sort((a, b) => (b.signatureCount || 0) - (a.signatureCount || 0));
    } else {
      filtered.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    }

    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state">No approved petitions here yet. Click <strong>+ Start Petition</strong> to create the first one!</div>`;
      return;
    }

    container.innerHTML = filtered
      .map((p) => {
        const count = p.signatureCount || 0;
        const goal = p.goal || 50;
        const pct = Math.min(100, Math.round((count / goal) * 100));
        const alreadySigned = Boolean(signedMap[p.id]);
        const reachedGoal = count >= goal;

        return `
          <article class="petition-card">
            <div>
              <div class="petition-meta">
                <a href="/${escapeHTML(p.topic)}" class="badge">${escapeHTML(p.topic)}</a>
                <span>Started by <strong>${escapeHTML(p.authorName)}</strong> (${escapeHTML(p.authorClass)})</span>
                ${reachedGoal ? `<span class="badge-milestone">Goal Reached!</span>` : ""}
              </div>
              <h3>${escapeHTML(p.title)}</h3>
              <p>${escapeHTML(p.description)}</p>
            </div>
            <div class="petition-side">
              <div class="sig-count">${count} <span>of ${goal} signatures</span></div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%"></div>
              </div>
              ${p.lastSigner ? `<div class="recent-signers">Latest: ${escapeHTML(p.lastSigner)}</div>` : ""}
              <button
                class="btn ${alreadySigned ? "btn-outline" : "btn-primary"} sign-trigger"
                data-id="${p.id}"
                data-title="${escapeHTML(p.title)}"
                ${alreadySigned ? "disabled" : ""}
              >
                ${alreadySigned ? "Signed ✓" : "Sign Petition"}
              </button>
            </div>
          </article>
        `;
      })
      .join("");

    container.querySelectorAll(".sign-trigger").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("sign-petition-id").value = btn.dataset.id;
        document.getElementById("sign-petition-title").textContent = btn.dataset.title;
        document.getElementById("sign-modal").classList.add("open");
      });
    });
  }

  searchInput?.addEventListener("input", render);
  sortSelect?.addEventListener("change", render);
  render();
}

export function initAdminDebugPage() {
  injectLayout("debug");

  const loginView = document.getElementById("admin-login-view");
  const panelView = document.getElementById("admin-panel-view");
  const loginForm = document.getElementById("admin-login-form");
  const logoutBtn = document.getElementById("admin-logout-btn");
  const adminEmailLabel = document.getElementById("admin-email-label");

  onAuthStateChanged(auth, async (user) => {
    if (user) {
      loginView.style.display = "none";
      panelView.style.display = "block";
      adminEmailLabel.textContent = user.email;
      await loadAdminPetitions();
    } else {
      loginView.style.display = "block";
      panelView.style.display = "none";
    }
  });

  loginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("admin-email").value.trim();
    const password = document.getElementById("admin-password").value;
    const errEl = document.getElementById("admin-login-error");
    errEl.textContent = "";

    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      errEl.textContent = "Invalid admin email or password.";
    }
  });

  logoutBtn?.addEventListener("click", () => signOut(auth));

  async function loadAdminPetitions() {
    const pendingList = document.getElementById("pending-petitions-list");
    const approvedList = document.getElementById("approved-petitions-list");

    const snap = await getDocs(collection(db, "petitions"));
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const pending = items.filter((i) => i.status === "pending");
    const approved = items.filter((i) => i.status === "approved");

    pendingList.innerHTML = pending.length
      ? pending
          .map(
            (p) => `
          <div class="petition-card">
            <div>
              <div class="petition-meta">
                <span class="badge">${escapeHTML(p.topic)}</span>
                <span>By ${escapeHTML(p.authorName)} (${escapeHTML(p.authorClass)}) • Goal: ${p.goal}</span>
              </div>
              <h3>${escapeHTML(p.title)}</h3>
              <p>${escapeHTML(p.description)}</p>
            </div>
            <div class="petition-side">
              <button class="btn btn-success" data-approve="${p.id}">Approve & Publish</button>
              <button class="btn btn-danger" data-delete="${p.id}">Reject & Delete</button>
            </div>
          </div>
        `
          )
          .join("")
      : `<div class="empty-state">No petitions waiting for approval.</div>`;

    approvedList.innerHTML = approved.length
      ? approved
          .map(
            (p) => `
          <div class="petition-card">
            <div>
              <div class="petition-meta">
                <span class="badge">${escapeHTML(p.topic)}</span>
                <span>${p.signatureCount || 0} / ${p.goal} signatures</span>
              </div>
              <h3>${escapeHTML(p.title)}</h3>
              <p>${escapeHTML(p.description)}</p>
            </div>
            <div class="petition-side">
              <button class="btn btn-outline" data-view-sigs="${p.id}">View Signers</button>
              <button class="btn btn-danger" data-delete="${p.id}">Delete Petition</button>
            </div>
          </div>
        `
          )
          .join("")
      : `<div class="empty-state">No published petitions yet.</div>`;

    document.querySelectorAll("[data-approve]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await updateDoc(doc(db, "petitions", btn.dataset.approve), { status: "approved" });
        await loadAdminPetitions();
      });
    });

    document.querySelectorAll("[data-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this petition permanently?")) return;
        await deleteDoc(doc(db, "petitions", btn.dataset.delete));
        await loadAdminPetitions();
      });
    });

    document.querySelectorAll("[data-view-sigs]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sigSnap = await getDocs(collection(db, "petitions", btn.dataset.viewSigs, "signatures"));
        if (sigSnap.empty) {
          alert("No signatures yet.");
          return;
        }
        const names = sigSnap.docs.map((d) => `${d.data().name} (${d.data().className})`).join("\n");
        alert("Verified Signers:\n\n" + names);
      });
    });
  }
}

// before first paint: somebody who is signed in, or who opened a gift link, never sees the sign-in page flash by
try { if (localStorage.getItem("vram.token") || sessionStorage.getItem("vram.gift") || /^#gift=/.test(location.hash)) document.documentElement.classList.add("wait"); } catch { /* storage is blocked: the page starts at the sign-in */ }

// a gift link lands here first, so chat apps can show how much is in it; the code after the # stays in this browser
const c = location.hash.match(/^#([a-f0-9]{40})$/);
location.replace(c ? `../app.html#gift=${c[1]}` : "../app.html");

(async function () {
  const status = document.getElementById('status');
  try {
    const res = await fetch('/api/hello');
    const data = await res.json();
    status.textContent = data.message;
  } catch (err) {
    status.textContent = 'Failed to fetch from server.';
    console.error(err);
  }
})();

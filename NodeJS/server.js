'use strict';
const express = require('express');
const path = require('path');

function createApp() {
  const app = express();

  // Parse JSON bodies
  app.use(express.json());

  // Serve static client files
  app.use(express.static(path.join(__dirname, 'public')));

  // Simple API endpoint
  app.get('/api/hello', (req, res) => {
    res.json({ message: 'Hello from the Express server \uD83D\uDC4B' });
  });

  return app;
}

// Start server only when run directly (not when imported)
if (require.main === module) {
  const app = createApp();
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server listening at http://localhost:${PORT}`);
  });
}

module.exports = { createApp };

'use strict';
const express = require('express');
const path = require('path');
const axios = require('axios');

function createClientApp() {
  const app = express();

  // View engine setup
  app.set('views', path.join(__dirname, 'views'));
  app.set('view engine', 'ejs');

  // Static files (reuse server's public folder)
  app.use(express.static(path.join(__dirname, 'public')));

  // Home page renders data from backend server
  app.get('/', async (req, res) => {
    try {
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      // Assume backend server runs on port 3000
      const backendUrl = process.env.SERVER_URL || 'http://localhost:3000';
      const { data } = await axios.get(`${backendUrl}/api/hello`);
      res.render('index', { message: data.message });
    } catch (err) {
      console.error(err);
      res.status(500).render('index', { message: 'Failed to reach backend server.' });
    }
  });

  return app;
}

if (require.main === module) {
  const app = createClientApp();
  const PORT = process.env.CLIENT_PORT || 3001;
  app.listen(PORT, () => {
    console.log(`Client listening at http://localhost:${PORT}`);
    console.log(`Proxying to backend: ${process.env.SERVER_URL || 'http://localhost:3000'}`);
  });
}

module.exports = { createClientApp };

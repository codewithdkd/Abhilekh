"use strict";

const { createApp } = require("./app");

const { app, config } = createApp();

app.listen(config.port, "0.0.0.0", () => {
  console.log(
    `[Abhilekh API] Listening on http://0.0.0.0:${config.port} (backend=${config.dbBackend}, mail=${config.mailMode}, storage=${config.storageProvider})`
  );
});

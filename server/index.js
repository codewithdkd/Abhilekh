"use strict";

const { getConfig } = require("./lib/config");
const { createApp } = require("./app");

const config = getConfig();
const { server } = createApp(config);

server.listen(config.port, config.host, () => {
  console.log(`Abhilekh server listening on http://${config.host}:${config.port}`);
  console.log(`Mode: ${config.nodeEnv} | Dev tools: ${config.enableDevTools ? "ENABLED" : "DISABLED"}`);
  console.log(`Shared mailbox: ${config.sharedMailboxEmail} | Storage: ${config.storageProvider}`);
});

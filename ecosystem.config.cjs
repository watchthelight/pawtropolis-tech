const { existsSync } = require('node:fs');
const path = require('node:path');

module.exports = {
  apps: [
    {
      name: 'pawtropolis',
      script: 'dist/index.js',
      cwd: '/home/ubuntu/pawtropolis-tech',
      exec_mode: 'fork',
      node_args: '--env-file=.env --env-file=.env.build',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 5000,
      // 15s grace before SIGKILL. Lets in-flight interactions, db migrations,
      // and bulk fetches drain on restart instead of being truncated.
      kill_timeout: 15000,
      env: {
        NODE_ENV: 'production',
        // `full` scanned every page of the multi-GB file at every boot, minutes with the
        // bot offline. The off-process scheduler runs the periodic check instead.
        DB_HEALTHCHECK_MODE: 'quick'
      }
    },
    {
      name: 'pawtropolis-web',
      script: 'web/build/index.js',
      cwd: '/home/ubuntu/pawtropolis-tech',
      node_args: '--env-file=.env',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 5000,
      // 10s grace for in-flight HTTP requests to drain on restart.
      kill_timeout: 10000,
      env: {
        NODE_ENV: 'production',
        PORT: '3000',
        ORIGIN: 'https://pawtropolis.tech',
        PROTOCOL_HEADER: 'X-Forwarded-Proto',
        HOST_HEADER: 'X-Forwarded-Host',
        ADDRESS_HEADER: 'X-Forwarded-For',
        XFF_DEPTH: '2',
        // Supplier files and product pictures in /dashboard/merch. The adapter stops at 512K.
        BODY_SIZE_LIMIT: '12M'
      }
    },
    // The shop: the same build under its own address. It gets no Discord or session
    // secrets, so it has an env file of its own. No such file on the host, no shop: a
    // deploy cannot open it by accident. See docs/merch/launch-runbook.md.
    ...(existsSync(path.join(__dirname, '.env.merch')) ? [{
      name: 'pawtropolis-merch',
      script: 'web/build/index.js',
      cwd: '/home/ubuntu/pawtropolis-tech',
      node_args: '--env-file=.env.merch',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 5000,
      kill_timeout: 10000,
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '3005',
        ORIGIN: 'https://merch.pawtropolis.tech',
        ADDRESS_HEADER: 'X-Forwarded-For',
        XFF_DEPTH: '2'
      }
    }] : [])
  ]
};

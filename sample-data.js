/**
 * Built-in Sample Presets for DiffView
 * Allows users on GitHub Pages to test the app instantly with rich examples.
 */
window.DiffSamples = {
  javascript: {
    name: 'JavaScript / TypeScript Refactor',
    fileA: 'payment_processor_v1.js',
    fileB: 'payment_processor_v2.js',
    textA: `function processPayment(user, amount, currency) {
  // Check user balance
  if (user.balance < amount) {
    console.log("Error: insufficient funds for user " + user.id);
    return false;
  }

  // Deduct balance
  user.balance = user.balance - amount;

  // Process transaction
  var txn = {
    userId: user.id,
    amount: amount,
    currency: currency,
    status: "PENDING",
    createdAt: new Date()
  };

  database.save(txn);
  return true;
}`,
    textB: `async function processPayment(user, amount, currency = "USD") {
  // Validate input parameters
  if (amount <= 0) {
    throw new Error("Payment amount must be greater than zero");
  }

  // Verify wallet balance
  if (user.balance < amount) {
    logger.warn(\`Insufficient funds for user \${user.id}. Needed: \${amount}, Available: \${user.balance}\`);
    return { success: false, reason: "INSUFFICIENT_FUNDS" };
  }

  // Atomically debit account
  user.balance -= amount;

  // Record completed ledger transaction
  const txn = {
    id: crypto.randomUUID(),
    userId: user.id,
    amount,
    currency,
    status: "COMPLETED",
    timestamp: Date.now()
  };

  await database.transactions.insert(txn);
  return { success: true, transactionId: txn.id };
}`
  },

  json: {
    name: 'JSON Configuration',
    fileA: 'config.production.json',
    fileB: 'config.staging.json',
    textA: `{
  "appName": "DiffView Server",
  "version": "1.0.4",
  "environment": "production",
  "port": 8080,
  "database": {
    "host": "db.prod.internal",
    "port": 5432,
    "maxConnections": 50,
    "ssl": true
  },
  "features": {
    "analytics": true,
    "betaUi": false,
    "rateLimiting": true
  },
  "cacheTtlSeconds": 3600
}`,
    textB: `{
  "appName": "DiffView Server",
  "version": "1.1.0-rc.2",
  "environment": "staging",
  "port": 3000,
  "debug": true,
  "database": {
    "host": "localhost",
    "port": 5432,
    "maxConnections": 10,
    "ssl": false
  },
  "features": {
    "analytics": false,
    "betaUi": true,
    "rateLimiting": false,
    "vectorSearch": true
  },
  "cacheTtlSeconds": 60
}`
  },

  markdown: {
    name: 'Markdown Documentation',
    fileA: 'RELEASE_NOTES_v1.md',
    fileB: 'RELEASE_NOTES_v2.md',
    textA: `# Release Notes - v1.0.0

Welcome to DiffView!

## Features
- Basic text difference viewing
- Line numbers
- Red and green color highlights

## Known Bugs
- Large files may cause sluggish scrolling.
- Only unified view is supported.`,
    textB: `# Release Notes - v2.0.0

Welcome to DiffView 2.0! Built for speed, precision, and GitHub Pages.

## New Features
- **Side-by-Side (Split) & Unified view** modes
- **Intra-line word & character difference highlighting**
- **Expandable / collapsible context folding**
- **Drag-and-Drop** file loading
- **Export to unified .patch file or copy to clipboard**
- Full dark / light theme support with persistent settings
- Fast Myers O(ND) algorithm with prefix/suffix trimming

## Performance Improvements
- 10x faster diff rendering with zero external runtime dependencies.`
  }
};

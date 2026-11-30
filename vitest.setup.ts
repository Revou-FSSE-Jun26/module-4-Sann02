import fc from 'fast-check';

// Applied inside each test worker.
fc.configureGlobal({ numRuns: 100 });

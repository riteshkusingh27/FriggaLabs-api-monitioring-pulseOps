import { createDemoApp } from './app.js';

const allowModeChanges = process.argv.includes('--development') && process.env.NODE_ENV !== 'production';

createDemoApp({ allowModeChanges }).listen(4000, '127.0.0.1', () => {
  console.log('PulseOps demo API is listening at http://127.0.0.1:4000');
});

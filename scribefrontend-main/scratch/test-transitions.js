require('dotenv').config({ path: '.env.local' });
const { isValidStateTransition } = require('./src/lib/clinical/consultation-state');

console.log('Testing isValidStateTransition:');
console.log('RECORDING -> RECORDING:', isValidStateTransition('RECORDING', 'RECORDING'));
console.log('PROCESSING -> PROCESSING:', isValidStateTransition('PROCESSING', 'PROCESSING'));
console.log('RECORDING -> PROCESSING:', isValidStateTransition('RECORDING', 'PROCESSING'));
console.log('PROCESSING -> AI_REVIEW:', isValidStateTransition('PROCESSING', 'AI_REVIEW'));
console.log('AI_REVIEW -> CLINICAL_ENTRY:', isValidStateTransition('AI_REVIEW', 'CLINICAL_ENTRY'));
console.log('CLINICAL_ENTRY -> COMPLETED:', isValidStateTransition('CLINICAL_ENTRY', 'COMPLETED'));

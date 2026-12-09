// The Endo packages expect the SES environment (global `assert`, `harden`): lock down first.
import 'ses';
lockdown({ errorTaming: 'unsafe', consoleTaming: 'unsafe', overrideTaming: 'severe' });

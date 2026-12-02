import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, signOut } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-functions.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const functions = getFunctions(app, 'southamerica-east1');
const $ = (id) => document.getElementById(id);
let verifier = null;
let confirmation = null;
function phoneDigits(value) { return String(value || '').replace(/\D/g, '').slice(-11); }
function status(message) { $('status').textContent = message || ''; }
async function loadProfile() {
  const getProfile = httpsCallable(functions, 'getMyPlayerProfile');
  const response = await getProfile({});
  $('login-panel').classList.add('hidden');
  $('profile-panel').classList.remove('hidden');
  if (!response.data?.linked) {
    $('profile-state').textContent = 'Este telefone ainda não está vinculado a um perfil de jogador. Entre em uma partida pelo convite para criar seu vínculo.';
    return;
  }
  $('profile-state').textContent = 'Perfil localizado. Suas preferências podem ser alteradas a qualquer momento.';
  $('profile-fields').classList.remove('hidden');
  $('display-name').value = response.data.displayName || '';
  $('public-opt-in').checked = response.data.visibility === 'public';
  $('category').value = response.data.category || 'unspecified';
}
$('send-code').addEventListener('click', async () => {
  const phone = phoneDigits($('phone').value);
  if (phone.length < 10) return status('Informe o WhatsApp com DDD.');
  try {
    auth.languageCode = 'pt-BR';
    verifier ||= new RecaptchaVerifier(auth, 'recaptcha', { size: 'normal' });
    confirmation = await signInWithPhoneNumber(auth, '+55' + phone, verifier);
    $('otp-panel').classList.remove('hidden');
    status('Código enviado. Confira seu SMS.');
  } catch (error) {
    verifier?.clear(); verifier = null;
    status(error.message || 'Não foi possível enviar o código.');
  }
});
$('verify-code').addEventListener('click', async () => {
  const code = String($('otp').value || '').replace(/\D/g, '');
  if (!confirmation || code.length !== 6) return status('Informe o código de seis dígitos.');
  try {
    await confirmation.confirm(code);
    await loadProfile();
    status('');
  } catch (error) { status(error.message || 'Código inválido.'); }
});
$('save-profile').addEventListener('click', async () => {
  try {
    const save = httpsCallable(functions, 'setPlayerProfileVisibility');
    await save({
      displayName: $('display-name').value.trim(),
      publicOptIn: $('public-opt-in').checked,
      category: $('category').value,
    });
    status('Preferências salvas. A publicação será refletida na próxima atualização do ranking.');
  } catch (error) { status(error.message || 'Não foi possível salvar as preferências.'); }
});
$('logout').addEventListener('click', async () => {
  await signOut(auth);
  $('profile-panel').classList.add('hidden');
  $('login-panel').classList.remove('hidden');
  $('otp-panel').classList.add('hidden');
  status('Sessão encerrada.');
});

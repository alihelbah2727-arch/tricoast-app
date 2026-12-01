import { Loader2, Lock, ShieldCheck } from 'lucide-react';

/**
 * The code gate in front of the customer contract page. The customer enters the
 * 6-digit code texted to their phone; once the code expires they can request a
 * new one, which replaces it.
 *
 * `fr` renders the gate in Canadian French for a Quebec / French customer — the
 * backend sends the quote's document language along with the code state.
 */
export default function ContractCodeGate({
  accessState,
  clock,
  codeInput,
  onCodeChange,
  codeError,
  codeNotice,
  verifying,
  requesting,
  onVerify,
  onRequest,
  fr = false,
}) {
  const L = (en, french) => (fr ? french : en);
  // A contract link can arrive before any code was ever texted (an older send).
  // Nothing opens it without a code, so the customer is offered one instead.
  const hasCode = Boolean(accessState?.expires_at);
  const expiresMs = hasCode ? new Date(accessState.expires_at).getTime() : 0;
  const msLeft = Math.max(0, expiresMs - clock);
  const expired = !hasCode || msLeft <= 0;
  const mins = Math.floor(msLeft / 60000);
  const secs = Math.floor((msLeft % 60000) / 1000);
  const countdown = `${mins}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-gray-100 py-10 px-4 flex items-start justify-center">
      <div className="w-full max-w-md bg-white rounded-xl shadow p-8">
        <div className="w-12 h-12 rounded-full bg-orange-50 flex items-center justify-center mb-5">
          <Lock className="w-6 h-6 text-orange-500" />
        </div>
        <h1 className="text-xl font-bold text-gray-800">
          {L('Verify your contract access', 'Vérifiez l’accès à votre contrat')}
        </h1>
        <p className="text-sm text-gray-500 mt-2 leading-relaxed">
          {!hasCode
            ? <>{L(
                'For your protection, this contract opens only with a code we text you. Tap below and we’ll send a 6-digit code to the phone number on file.',
                'Pour votre protection, ce contrat ne s’ouvre qu’avec un code que nous vous textons. Appuyez ci-dessous et nous enverrons un code à 6 chiffres au numéro de téléphone au dossier.',
              )}</>
            : accessState?.phone_masked
              ? <>{L('We texted a 6-digit code to', 'Nous avons texté un code à 6 chiffres au')} <strong>{accessState.phone_masked}</strong>. {L('Enter it below to open your contract.', 'Entrez-le ci-dessous pour ouvrir votre contrat.')}</>
              : <>{L('We texted you a 6-digit code. Enter it below to open your contract.', 'Nous vous avons texté un code à 6 chiffres. Entrez-le ci-dessous pour ouvrir votre contrat.')}</>}
        </p>

        <div className="mt-6">
          <label className="text-xs font-semibold uppercase tracking-wide text-gray-400">
            {L('Access code', 'Code d’accès')}
          </label>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={codeInput}
            onChange={(e) => onCodeChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
            onKeyDown={(e) => { if (e.key === 'Enter') onVerify(); }}
            placeholder="000000"
            className="mt-1.5 w-full border border-gray-300 rounded-lg px-4 py-3 text-2xl tracking-[0.4em] text-center font-semibold focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
        </div>

        {codeError && <p className="mt-3 text-sm text-red-600">{codeError}</p>}
        {codeNotice && <p className="mt-3 text-sm text-emerald-700">{codeNotice}</p>}

        <button
          onClick={onVerify}
          disabled={verifying || codeInput.length !== 6}
          className="mt-5 w-full flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-orange-500 text-white font-semibold hover:bg-orange-600 disabled:opacity-50"
        >
          {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
          {verifying ? L('Checking code…', 'Vérification du code…') : L('Open my contract', 'Ouvrir mon contrat')}
        </button>

        <div className="mt-5 pt-5 border-t border-gray-100 text-center">
          {hasCode && (
            <p className="text-xs text-gray-500">
              {expired
                ? L('Your code has expired.', 'Votre code est expiré.')
                : L(`Your code expires in ${countdown}.`, `Votre code expire dans ${countdown}.`)}
            </p>
          )}
          <button
            onClick={onRequest}
            disabled={!expired || requesting}
            className="mt-2 text-sm font-semibold text-orange-600 hover:text-orange-700 disabled:text-gray-400 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
          >
            {requesting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {requesting
              ? L('Sending a new code…', 'Envoi d’un nouveau code…')
              : hasCode
                ? L('Send me a new code', 'M’envoyer un nouveau code')
                : L('Text me the code', 'Textez-moi le code')}
          </button>
          {hasCode && !expired && (
            <p className="text-[11px] text-gray-400 mt-1">
              {L('A new code can be requested once this one expires.', 'Un nouveau code peut être demandé une fois celui-ci expiré.')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
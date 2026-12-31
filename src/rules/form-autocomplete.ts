// Which fields ask for a detail of the person who fills them, and whether
// `autocomplete` says which. A field counts only when its type, its name or its
// whole label clearly says so: a wrong guess fails a page for a field that has
// no token to give.
import type { HTMLElement } from 'node-html-parser';
import { cut, elements, oneLine, pageHtml, tagOf, wordsOf, type Check } from '../own/check.ts';
import { fieldsOf, wordsIn, type Field } from '../own/controls.ts';

// the autofill field names of the HTML standard
const TOKENS = new Set([
  'name', 'honorific-prefix', 'given-name', 'additional-name', 'family-name', 'honorific-suffix', 'nickname',
  'username', 'new-password', 'current-password', 'one-time-code', 'organization-title', 'organization',
  'street-address', 'address-line1', 'address-line2', 'address-line3', 'address-level4', 'address-level3',
  'address-level2', 'address-level1', 'country', 'country-name', 'postal-code', 'cc-name', 'cc-given-name',
  'cc-additional-name', 'cc-family-name', 'cc-number', 'cc-exp', 'cc-exp-month', 'cc-exp-year', 'cc-csc', 'cc-type',
  'transaction-currency', 'transaction-amount', 'language', 'bday', 'bday-day', 'bday-month', 'bday-year', 'sex',
  'url', 'photo', 'tel', 'tel-country-code', 'tel-national', 'tel-area-code', 'tel-local', 'tel-local-prefix',
  'tel-local-suffix', 'tel-extension', 'email', 'impp',
]);

// words of a field's name or id, in a row
const ADDRESS_WORDS = ['street', 'address line', 'postcode', 'postal code', 'postalcode', 'zip code', 'zipcode', 'zip'];
const OTHER_WORDS = [
  'email', 'e mail', 'phone', 'phone number', 'phonenumber', 'first name', 'firstname', 'last name', 'lastname',
  'full name', 'fullname', 'given name', 'family name', 'username', 'user name', 'card number', 'cardnumber',
  'cc number', 'ccnumber', 'cc num', 'cc exp', 'card expiry', 'card holder', 'cardholder', 'name on card', 'cvc',
  'cvv', 'otp', 'totp', 'one time code', 'one time password',
];
// words that make such a name about something else, as in `email_frequency`
const ABOUT = new Set([
  'type', 'model', 'format', 'frequency', 'subject', 'body', 'message', 'template', 'notification', 'notifications',
  'preference', 'preferences', 'search', 'query', 'filter',
]);
const PASSWORD_WORDS = new Set(['password', 'passwd', 'pwd', 'pass']);

// whole labels, in English, German, French, Spanish, Portuguese, Italian and Dutch
const ADDRESS_LABELS = [
  'street', 'street address', 'address line 1', 'address line 2', 'postcode', 'postal code', 'zip', 'zip code',
  'straße', 'strasse', 'postleitzahl', 'plz', 'rue', 'code postal', 'calle', 'código postal', 'rua', 'cep',
  'codice postale', 'straat',
];
const OTHER_LABELS = [
  'email', 'e-mail', 'email address', 'e-mail address', 'phone', 'phone number', 'telephone', 'telephone number',
  'first name', 'last name', 'full name', 'given name', 'family name', 'surname', 'your name', 'username',
  'user name', 'card number', 'name on card', 'cvc', 'cvv', 'one-time code',
  'e-mail-adresse', 'telefon', 'telefonnummer', 'vorname', 'nachname', 'benutzername', 'kartennummer',
  'adresse e-mail', 'courriel', 'téléphone', 'numéro de téléphone', 'prénom', 'nom de famille', 'nom d’utilisateur',
  "nom d'utilisateur", 'numéro de carte',
  'correo', 'correo electrónico', 'teléfono', 'número de teléfono', 'apellido', 'apellidos', 'nombre de usuario',
  'número de tarjeta', 'telefone', 'sobrenome', 'nome de usuário', 'número do cartão',
  'indirizzo email', 'telefono', 'numero di telefono', 'cognome', 'nome utente', 'numero di carta',
  'e-mailadres', 'telefoonnummer', 'voornaam', 'achternaam', 'gebruikersnaam', 'kaartnummer',
];
const PASSWORD_LABELS = new Set([
  'password', 'current password', 'new password', 'confirm password', 'passwort', 'kennwort', 'mot de passe',
  'contraseña', 'senha', 'wachtwoord',
]);
const BEFORE_LABEL = /^(your|ihre?|votre|tu|su|seu|sua|uw|je) /;
const LABEL = 60;          // characters up to which a label is taken as one of these

const NOT_PERSONAL = new Set(['search', 'checkbox', 'radio', 'file']);

// a label without what marks the field as required or not
function bareLabel(label: string): string {
  if (label.length > LABEL) return '';
  return oneLine(label.toLowerCase().replace(/\([^()]*\)/g, ' ').replace(/[*:]/g, ' '));
}

function isPersonal({ element, type, label }: Field): boolean {
  if (type === 'email' || type === 'tel') return true;
  if (NOT_PERSONAL.has(type)) return false;
  const words = wordsIn(element.getAttribute('name') || element.getAttribute('id') || '');
  const text = bareLabel(label);
  if (type === 'password') {
    // a secret of another kind, such as an API key, has no token
    return words.some((word) => PASSWORD_WORDS.has(word)) || PASSWORD_LABELS.has(text);
  }
  if (words.some((word) => ABOUT.has(word))) return false;
  const joined = ` ${words.join(' ')} `;
  const forms = [text, text.replace(BEFORE_LABEL, '')];
  // a list or a long text is no place for a name or a number
  const listed = type === 'select' || type === 'textarea';
  const wanted = listed ? ADDRESS_WORDS : [...ADDRESS_WORDS, ...OTHER_WORDS];
  const labels = listed ? ADDRESS_LABELS : [...ADDRESS_LABELS, ...OTHER_LABELS];
  return wanted.some((each) => joined.includes(` ${each} `)) || forms.some((each) => labels.includes(each));
}

const isValid = (value: string): boolean => {
  const words = value.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.at(-1) === 'webauthn') words.pop();
  return words.length > 0 && TOKENS.has(words[words.length - 1]!);
};

// the fields that a form with autocomplete="off" turns it off for
function turnedOff(root: HTMLElement): Set<HTMLElement> {
  const off = new Set<HTMLElement>();
  for (const form of elements(root)) {
    if (tagOf(form) !== 'form' || off.has(form)
      || !wordsOf(form, 'autocomplete').some((word) => word.toLowerCase() === 'off')) continue;
    off.add(form);
    for (const under of elements(form)) off.add(under);
  }
  return off;
}

export const formAutocomplete: Check = {
  rule: 'form-autocomplete',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const fields = fieldsOf(root)
      .filter((field) => !field.unsure && !field.element.hasAttribute('readonly') && isPersonal(field));
    if (fields.length === 0) return { status: 'skip', message: 'the page has no field for a personal detail' };
    const lacking = fields.filter(({ element }) => !isValid(element.getAttribute('autocomplete') ?? ''));
    if (lacking.length === 0) {
      return { status: 'pass', message: 'every field for a personal detail has an autocomplete value' };
    }
    const off = turnedOff(root);
    const unset = fields.every(({ element }) => !element.hasAttribute('autocomplete') && !off.has(element));
    const fails = unset && fields.length >= 3;
    const { type, name } = lacking[0]!;
    const noun = fields.length === 1 ? 'field for personal details has'
      : `fields for personal details ${lacking.length === 1 ? 'has' : 'have'}`;
    return {
      status: fails ? 'fail' : 'warn',
      message: `${lacking.length} of ${fields.length} ${noun} no autocomplete `
        + `${fails ? 'attribute' : 'value that says what belongs in it'}, the first of type "${cut(type)}" `
        + `${name === '' ? 'without a name' : `with name="${cut(name)}"`}`,
    };
  },
};

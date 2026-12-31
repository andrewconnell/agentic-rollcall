import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('form-autocomplete', html);

const none = { status: 'skip', message: 'the page has no field for a personal detail' };

describe('form-autocomplete', () => {
  it('does not judge a honeypot with the names of personal details', async () => {
    const trap = '<div class="hidden"><input name="email"><input name="phone"><input name="zip"></div>';
    await expect(judgePage('form-autocomplete', `<form>${trap}</form>`)).resolves.toHaveProperty('status', 'skip');
  });

  it.each([
    '', '<input type="search" name="email">', '<input type="checkbox" name="email">', '<input type="radio" name="zip">',
    '<input type="file" name="zip">', '<input name="q" aria-label="Search">', '<textarea name="comment"></textarea>',
    '<input name="billingAddress1">', '<input name="name" aria-label="Name">', '<input name="product_name">',
    '<textarea name="email_body"></textarea>', '<select name="email_frequency"></select>',
    '<select name="phone_model"></select>', '<input name="search_email">', '<input type="password" name="api_key">',
    '<input type="email" class="hp-field">', '<input type="email" readonly>', '<input type="email" hidden>',
    '<label>Search by email domain <input></label>', `<input aria-label="email${' '.repeat(3)}${'x'.repeat(60)}">`,
  ])('skips %s', async (html) => {
    await expect(run(html)).resolves.toEqual(none);
  });

  it.each([
    'type="email"', 'type="tel"', 'name="email"', 'name="user_e-mail"', 'id="PhoneNumber"', 'name="firstName"',
    'name="lastname"', 'name="full_name"', 'name="given-name"', 'name="family.name"', 'name="street"',
    'name="address_line_1"', 'name="postcode"', 'name="postal_code"', 'name="zipCode"', 'name="zip"',
    'name="customer[zip]"', 'name="username"', 'name="card_number"', 'name="cc-number"', 'name="cvc"', 'name="otp"',
    'name="one_time_code"', 'type="password" name="password"', 'type="password" id="pwd"',
    'aria-label="Email address *"', 'aria-label="Your phone number:"', 'aria-label="E-Mail-Adresse"',
    'aria-label="Prénom (obligatoire)"', 'aria-label="Código postal"', 'aria-label="Cognome"',
    'aria-label="Achternaam"', 'aria-label="Benutzername"', 'type="password" aria-label="Mot de passe"',
  ])('asks %s for its purpose', async (field) => {
    await expect(run(`<input ${field}>`)).resolves.toMatchObject({ status: 'warn' });
  });

  it('asks a textarea for the street', async () => {
    await expect(run('<textarea name="street"></textarea>')).resolves.toMatchObject({ status: 'warn' });
  });

  it.each(['email', 'EMAIL', 'shipping street-address', 'username webauthn', 'section-a billing cc-number',
    'work tel'])('passes autocomplete="%s"', async (value) => {
    await expect(run(`<input type="email" autocomplete="${value}">`)).resolves.toEqual({
      status: 'pass', message: 'every field for a personal detail has an autocomplete value',
    });
  });

  it.each(['nope', 'off', 'on', '', 'webauthn'])('warns on autocomplete="%s"', async (value) => {
    await expect(run(`<input type="email" name="e" autocomplete="${value}">`)).resolves.toEqual({
      status: 'warn',
      message: '1 of 1 field for personal details has no autocomplete value that says what belongs in it, '
        + 'the first of type "email" with name="e"',
    });
  });

  it('counts one that lacks it among several', async () => {
    await expect(run('<input type="email" autocomplete="email"><input type="tel">')).resolves.toEqual({
      status: 'warn',
      message: '1 of 2 fields for personal details has no autocomplete value that says what belongs in it, '
        + 'the first of type "tel" without a name',
    });
  });

  const three = '<input type="email"><input type="tel"><input name="zip">';

  it('fails 3 or more such fields when none has the attribute', async () => {
    await expect(run(`<form>${three}</form>`)).resolves.toEqual({
      status: 'fail',
      message: '3 of 3 fields for personal details have no autocomplete attribute, the first of type "email" without a name',
    });
  });

  it('only warns when one of them has it, or the form sets it off', async () => {
    await expect(run(`${three}<input name="street" autocomplete="street-address">`)).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('3 of 4 fields') as string,
    });
    await expect(run(`<form autocomplete="OFF" id="f">${three}</form>`)).resolves.toMatchObject({ status: 'warn' });
    await expect(run(`<input type="email" autocomplete="off">${three}`)).resolves.toMatchObject({ status: 'warn' });
    await expect(run('<input type="email"><input type="tel">')).resolves.toMatchObject({ status: 'warn' });
  });
});

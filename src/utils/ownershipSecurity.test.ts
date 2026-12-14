import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAuthorizedOwnerEmail,
  isVerifiedMasterOwnerUser,
  maskRecoveryKey,
  normalizeOwnerEmail,
  validateOwnerPassword,
  validateOwnerPin,
} from './ownershipSecurity';

test('normalizeOwnerEmail trims and lowercases email safely', () => {
  assert.equal(normalizeOwnerEmail('  MadhushniMadhushni@Gmail.COM '), 'madhushnimadhushni@gmail.com');
  assert.equal(normalizeOwnerEmail(null), '');
});

test('isAuthorizedOwnerEmail accepts only exact registered owner email', () => {
  const owner = 'madhushnimadhushni@gmail.com';
  assert.equal(isAuthorizedOwnerEmail('MADHUSHNIMADHUSHNI@gmail.com', owner), true);
  assert.equal(isAuthorizedOwnerEmail('hirus8794@gmail.com', owner), false);
  assert.equal(isAuthorizedOwnerEmail('attacker@evil.com', owner), false);
  assert.equal(isAuthorizedOwnerEmail('', owner), false);
});

test('isVerifiedMasterOwnerUser rejects unverified owner email spoofing', () => {
  const owner = 'madhushnimadhushni@gmail.com';
  assert.equal(
    isVerifiedMasterOwnerUser({ email: owner, emailVerified: false, masterEmail: owner }),
    false
  );
  assert.equal(
    isVerifiedMasterOwnerUser({ email: owner, emailVerified: undefined, masterEmail: owner }),
    false
  );
  assert.equal(
    isVerifiedMasterOwnerUser({ email: 'other@gmail.com', emailVerified: true, masterEmail: owner }),
    false
  );
  assert.equal(
    isVerifiedMasterOwnerUser({ email: owner, emailVerified: true, masterEmail: owner }),
    true
  );
});

test('validateOwnerPin rejects weak or malformed PINs and accepts strong PINs', () => {
  assert.equal(validateOwnerPin('12345').valid, false);
  assert.equal(validateOwnerPin('123456').valid, false);
  assert.equal(validateOwnerPin('000000').valid, false);
  assert.equal(validateOwnerPin('999999').valid, false);
  assert.equal(validateOwnerPin('482917').valid, true);
});

test('validateOwnerPassword enforces at least 8 characters', () => {
  assert.equal(validateOwnerPassword('').valid, false);
  assert.equal(validateOwnerPassword('1234567').valid, false);
  assert.equal(validateOwnerPassword('        ').valid, false);
  assert.equal(validateOwnerPassword('StrongOwner#2026').valid, true);
});

test('maskRecoveryKey conceals middle characters', () => {
  assert.equal(maskRecoveryKey('SLK-AABBCCDDEEFF1122'), 'SLK-AA••••••••1122');
  assert.equal(maskRecoveryKey('short'), '••••••••');
});

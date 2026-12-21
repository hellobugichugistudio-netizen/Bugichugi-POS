import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankStatementCsv } from '../src/utils/bankStatementCsv';

describe('bank statement CSV parser', () => {
  it('strips UTF-8 BOM and parses quoted commas and escaped quotes', () => {
    const rows = parseBankStatementCsv('\uFEFFDate,Description,Amount,Type,Reference\r\n2026-12-20,"Cafe, ""Main""",125.50,Debit,TX-1');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].description, 'Cafe, "Main"');
    assert.equal(rows[0].amountMinor, 12550);
    assert.equal(rows[0].direction, 'OUT');
    assert.equal(rows[0].reference, 'TX-1');
  });

  it('supports semicolon and tab separated exports', () => {
    const semicolon = parseBankStatementCsv('Date;Narration;Debit;Credit\n20/12/2026;Rent;1,200.00;');
    const tab = parseBankStatementCsv('Date\tDetails\tAmount\tDirection\n2026/12/20\tClient payment\t500\tCredit');
    assert.equal(semicolon[0].amountMinor, 120000);
    assert.equal(semicolon[0].direction, 'OUT');
    assert.equal(tab[0].direction, 'IN');
  });

  it('validates calendar dates rather than normalizing impossible dates', () => {
    assert.throws(() => parseBankStatementCsv('Date,Amount\n2026-02-30,100'), /invalid calendar date/i);
  });

  it('rejects both debit and credit values on one row', () => {
    assert.throws(() => parseBankStatementCsv('Date,Debit,Credit\n2026-12-20,100,50'), /both Debit and Credit/i);
  });

  it('rejects conflicting amount and debit/credit columns', () => {
    assert.throws(() => parseBankStatementCsv('Date,Amount,Debit,Credit\n2026-12-20,100,80,'), /conflicting Amount/i);
  });

  it('rejects malformed quotes and inconsistent column counts', () => {
    assert.throws(() => parseBankStatementCsv('Date,Description,Amount\n2026-12-20,"open,100'), /unclosed quoted field/i);
    assert.throws(() => parseBankStatementCsv('Date,Description,Amount\n2026-12-20,ok,100\n2026-12-21,short'), /inconsistent column counts/i);
  });

  it('rejects files with more than 500 transactions', () => {
    const rows = ['Date,Amount', ...Array.from({ length: 501 }, () => '2026-12-20,1')].join('\n');
    assert.throws(() => parseBankStatementCsv(rows), /Maximum 500/i);
  });
});

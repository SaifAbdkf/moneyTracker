import { describe, expect, it } from 'vitest';
import { parseBoursoStatement } from '../src/parsers/boursobank-pdf.ts';
import { layoutToPages } from './layout.ts';

// Made-up statement in BoursoBank's layout (as `pdftotext -layout` shows it), two pages.
const HEAD = `
                                                                                          Extrait de votre compte en EUR
                                                                                           BOURSOBANK
Date       N° de RIB                                                   Devise Période                                   Montant DA*        TAEG**            Page
           Banque Guichet N° de compte                      Clé RIB
01/12/2026 40618 80356     00012345678                        42        EUR       du 31/10/2026 au 30/11/2026                0,00 ¤         0,000000 %         1/2

                                                                                                             MOUVEMENTS EN EUR
Date
          Libellé                                                                                             Valeur              Débit                Crédit
opération`;
const FOOTER = `



            A réception d'un extrait de compte vous disposez d'un délai de quatre mois pour formuler toute réclamation auprès de votre service clientèle.
                           A défaut d'observation dans ce délai, nous considérons votre silence comme une approbation tacite des comptes.`;

const PAGE1 = `${HEAD}
                                                                                            SOLDE AU : 30/10/2026                                           100,00



02/11/2026 VIR INST JEAN TEST                                                                               01/11/2026                  19,50
                Virement de Marie TEST
02/11/2026      CARTE 30/10/26 UBER *EATS CB*0000                                                           02/11/2026                  10,69
05/11/2026 PRLV SEPA Imagine R - COMUTITRES SAS                                                             05/11/2026                 95,40
               Abonnement imagine R
               RUM FR00ZZZ000000
${FOOTER}`;

const PAGE2 = `${HEAD.replace('1/2', '2/2')}
 26/11/2026 VIR SEPA EMPLOYEUR TEST                                                                         26/11/2026                                    1.683,44
                 PAYE DU MOIS 11/26
 30/11/2026     CARTE 29/11/26 UBER *TRIP CB*0000                                                           30/11/2026                 12,56




                                 Nouveau solde en EUR :                                                                                                   1.645,29
                                                                                                                                         0,00                 0,00
                                 Montant frais bancaires* :
${FOOTER}`;

describe('BoursoBank PDF statement', () => {
  it('reads debits/credits by column, keeps continuation lines, and skips value dates and footers', () => {
    const s = parseBoursoStatement(layoutToPages(`${PAGE1}\f${PAGE2}`));
    expect(s).toMatchObject({
      accountId: '5678',
      currency: 'EUR',
      period: { from: '2026-10-31', to: '2026-11-30' },
      closingCents: 164529,
    });
    expect(s.rows).toEqual([
      {
        date: '2026-11-02',
        description: 'VIR INST JEAN TEST',
        descriptionExtra: 'Virement de Marie TEST',
        cents: -1950,
      },
      { date: '2026-11-02', description: 'CARTE 30/10/26 UBER *EATS CB*0000', cents: -1069 },
      {
        date: '2026-11-05',
        description: 'PRLV SEPA Imagine R - COMUTITRES SAS',
        descriptionExtra: 'Abonnement imagine R RUM FR00ZZZ000000',
        cents: -9540,
      },
      {
        date: '2026-11-26',
        description: 'VIR SEPA EMPLOYEUR TEST',
        descriptionExtra: 'PAYE DU MOIS 11/26',
        cents: 168344,
      },
      { date: '2026-11-30', description: 'CARTE 29/11/26 UBER *TRIP CB*0000', cents: -1256 },
    ]);
  });

  it("refuses a statement whose rows don't add up to the new balance", () => {
    const bad = PAGE2.replace('1.645,29', '1.645,30');
    expect(() => parseBoursoStatement(layoutToPages(`${PAGE1}\f${bad}`))).toThrow(/don't add up/);
  });

  it('rejects other banks’ statements', () => {
    expect(() => parseBoursoStatement(layoutToPages('Relevé de votre compte RBC'))).toThrow(
      /BoursoBank/,
    );
  });
});

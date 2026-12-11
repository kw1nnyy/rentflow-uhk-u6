# RentFlow – Prototyp aplikace pro zprostředkování pronájmu (Ú6)

Interaktivní webový prototyp informačního systému **RentFlow**, vytvořený podle analytického zadání z **Ú5** a cílového procesního modelu **TO-BE (`Process_RK_TOBE`)** včetně rozhodovací tabulky **DMN (`Decision_TriazBonity`)**.

- **Řešitelský tým:** Ivan Drach, *[Jméno a příjmení druhého člena týmu]*
- **Předmět / Skupina:** Modelování podnikových procesů (FIM UHK) – Úterý 14:55
- **Živá aplikace (GitHub Pages):** `https://<vas-login>.github.io/rentflow-uhk-u6/`

## Pokryté kroky TO-BE procesu
1. **Příjem poptávky (`Task_ImportCRM`):** Automatické založení karty klienta a případu v CRM.
2. **Prohlídka bytu (`Task_Prohlidka`, `Gateway_Zajem`):** Plánování termínu a vyhodnocení zájmu klienta.
3. **Klientský portál a OCR (`Task_OdeslatOdkaz`):** Kontrola čitelnosti dokladů (prahová hodnota ≥ 85 %).
4. **Skóring a DMN triáž (`Task_OveritBonituAPI`, `Task_TriazDMN`):** Vyhodnocení pravidel `Rule_1`–`Rule_5` (`hitPolicy="FIRST"`).
5. **Řešení výjimek (`Task_PosouditVyjimku`):** Eskalace středního rizika na právního specialistu a schválení majitelem.
6. **Paralelní běh (`Gateway_ParallelSplit`):** Generování e-smlouvy s QR platbou + PSD2 párování (vč. simulace `BoundaryEvent_Timer48h`) souběžně s přípravou předání makléřem.
7. **Předání bytu (`Task_PredatByt`):** Tabletový předávací e-protokol se zápisem měřidel a dotykovým podpisem na `<canvas>`.

## Spuštění aplikace
Aplikace nevyžaduje instalaci ani backend – běží přímo v prohlížeči (stav se ukládá do `localStorage`):
- Otevřete odkaz na **GitHub Pages** výše, nebo
- Stáhněte repozitář a otevřete soubor `index.html` v libovolném moderním prohlížeči.
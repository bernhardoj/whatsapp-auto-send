const fs = require('fs');
const path = require('path');
const {chromium} = require('playwright');

const CONTACT_TO_SEND = 70;

(async () => {
  const browser = await chromium.connectOverCDP('http://localhost:9222');

  const context = browser.contexts()[0];
  const pages = context.pages();

  const page = pages.find(p => p.url().includes('web.whatsapp.com'));

  if (!page) {
    console.log('Open WhatsApp Web in Edge first.');
    await browser.close();
    return;
  }

  console.log('Connected to:', page.url());

  const csvPath = path.join(__dirname, 'data.csv');

  // Read the CSV
  const allContacts = fs
    .readFileSync(csvPath, 'utf8')
    .split(/\r?\n/)
    .filter(line => line.trim() !== '')
    .map(line => {
      const [phone = '', status = ''] = line.split(',');
      return {phone, status};
    });

  // Only include the contact that we haven't send the message yet
  const seen = {};
  const contacts = allContacts.filter((contact) => {
    const hasSeen = seen[contact.phone];
    seen[contact.phone] = true;
    return !hasSeen && !contact.status;
  });

  try {
    let i = 0;
    // Iterate over the contact list
    for (const contact of contacts) {
      i++;
      // 1. Press New chat
      await page.locator('[aria-label="New chat"]').click();
      
      // 2. Press the search bar and search the contact
      const searchBar = page.locator('[aria-label="Search name, number or @username"]');
      await searchBar.waitFor({ state: 'visible', timeout: 20000 });
      await searchBar.fill(contact.phone);
      await page.waitForTimeout(1000);

      let contactName;
      // 3. Select the contact
      try {
        const firstResult = page
          .locator('[data-testid="new-chat-drawer"] [data-testid="message-yourself-row"], [data-testid="new-chat-drawer"] [data-testid="cell-frame-container"]')
          .first();
        await firstResult.waitFor({ state: 'visible', timeout: 2000 });

        contactName = (await firstResult.locator('[data-testid="cell-frame-title"]').textContent()).replace("(You)", "");
        await firstResult.click();
      } catch {
        contact.status = 'Tidak ada WA';
        console.log("Tidak ada WA");
        await page.locator('[aria-label="Back"]').click();
        continue;
      }

      // 4. Wait for the contact chat to show
      await page
        .getByTestId('conversation-info-header-chat-title')
        .filter({ hasText: contactName })
        .waitFor({ state: 'visible', timeout: 20000 });

      // 5. Add the TKN video attachment
      const attachmentButton = page.locator('#main footer [aria-label="Attach"]');
      await attachmentButton.waitFor({ state: 'visible', timeout: 20000 });
      await attachmentButton.click();
      const [fileChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByText('Photos & videos', { exact: true }).click(),
      ]);
      await fileChooser.setFiles(
        path.join(__dirname, 'tkn.mp4')
      );

      // 6. Type the caption
      const caption = page.locator('[data-testid="media-caption-input-container"]');
      await caption.waitFor({ state: 'visible', timeout: 30000 });
      await caption.fill(`
        *OKTOBER INI*

Dalam hingar bingar gempuran media sosial, isu kesehatan mental menjadi makin marak. 
Perasaan galau, kesepian, frustrasi, putus asa, kecemasan dan fenomena bunuh diri semakin meningkat.
*Adakah jalan keluar?*

*SEMINAR KEBANGUNAN PEMUDA 2026 - MAKASSAR*

*"INJIL, KESEHATAN JIWA & DAYA JUANG"*
Pdt. Jimmy Pardede
Pdt. Charles Marunduri

*JUMAT, 30 Oktober 2026*
*Pk. 19.00 WITA*
Hotel Myko - Diamond Ballroom
Jl. Boulevard Panakukang Mas
Makassar

GRATIS - Daftar, tempat terbatas:
bit.ly/tknpemudamakassar2026
https://wa.me/6282285005550
Setelah seminar bisa mendaftar untuk e-sertifikat. 

Ayo ajak teman dan kenalan kita untuk dikuatkan menghadapi tantangan jaman ini 🙏
        `.trim());

      // 7. SEND it
      await page.locator('[aria-label="Send 1 selected"]').click();
      await page.waitForTimeout(1000);

      const compose = page.locator('[data-testid="conversation-compose-box-input"]');
      await compose.waitFor({state: 'visible', timeout: 20000});

      compose.fill('Shalom, kami dari STEMI Makassar. Kami dapat nomor kamu dari data pendaftaran TKN 2024. Kami mau mengundang kembali untuk hadir pada TKN 2026. Ajak kenalan yang lain ya. Tuhan Yesus memberkati! 😄🙏');
      await page.locator('[aria-label="Send"]').click();

      // 8. Make sure the message is delivered
      const message = page
        .getByTestId('msg-container')
        .filter({
            hasText: 'bit.ly/tknpemudamakassar2026',
            has: page.locator('span[aria-label=" Sent "], span[aria-label=" Delivered "], span[aria-label=" Read "]'),
        });

      // 9.
      try {
        await message.waitFor({state: 'visible', timeout: 20000});  
        // Mark this contact as sent
        console.log('message sent to ', contact.phone)
        contact.status = 'Sent';
      } catch {
        // Mark this contact as failed to send
        console.log('message failed to send to ', contact.phone)
        contact.status = 'Failed';
      }
      if (i === CONTACT_TO_SEND) break;
    };
  } finally {
    // Save the CSV back
    fs.writeFileSync(
      csvPath,
      allContacts.map(({ phone, status }) => `${phone},${status}`).join('\n') + '\n'
    );
  }

  // Disconnect without intentionally closing Edge.
  await browser.close();
})();

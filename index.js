const fs = require('fs');
const path = require('path');
const {chromium} = require('playwright');

const CONTACT_TO_SEND = 50;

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

  let i = 0;
  try {
    // Iterate over the contact list
    for (const contact of contacts) {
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

      // 5. Add the attachment
      const attachmentButton = page.locator('#main footer [aria-label="Attach"]');
      await attachmentButton.waitFor({ state: 'visible', timeout: 20000 });
      await attachmentButton.click();
      const [fileChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByText('Photos & videos', { exact: true }).click(),
      ]);
      // TODO: SESUAIKAN nama filenya
      await fileChooser.setFiles(
        path.join(__dirname, 'natal.jpeg')
      );

      // 6. Type the caption
      const caption = page.locator('[data-testid="media-caption-input-container"]');
      await caption.waitFor({ state: 'visible', timeout: 30000 });
      // TODO: SESUAIKAN captionnya
      await caption.fill(`
        🎄 *YOU ARE INVITED!* 🎄

Halo teman-teman! Natal bukan sekadar perayaan. Natal adalah kabar bahwa Allah datang menjadi manusia untuk menyelamatkan kita.

Yuk rayakan bersama di:
*KKR NATAL PEMUDA, REMAJA & MAHASISWA*

📕 *“The Incarnate Grace” - Anugerah yang Menjadi Manusia*

📅 Sabtu, 12 Desember 2026
⏰ 18.30 WITA
⛪ Gereja MRII Makassar, 
📍 Jl. Sungai Saddang Lama No. D15 Lt. 4

🗣️ Vik. Melinda John Mesakh

Ajak temanmu, pacarmu, sahabatmu — semua boleh datang!

Daftar di sini ya 👉 bit.ly/natal26youth

Jangan datang sendiri, datang rame-rame! See you! 🙏✨
        `.trim());

      // 7. SEND it
      await page.locator('[aria-label="Send 1 selected"]').click();
      await page.waitForTimeout(1000);

      // TODO: SESUAIKAN pesan tambahannya
      const compose = page.locator('[data-testid="conversation-compose-box-input"]');
      await compose.waitFor({state: 'visible', timeout: 20000});

      compose.fill(`
        Shalom! 🎄

Kami dari Gereja MRII Makassar. Kami mendapatkan nomor kontak kamu dari data pendaftaran TKN 2026.

Kami ingin mengundang kamu untuk hadir dalam Natal Pemuda, Remaja, & Mahasiswa 2026! 🎄✨

Yuk, bersama-sama merayakan sukacita Natal dan bersekutu dengan teman-teman pemuda lainnya. Jangan lupa ajak teman-teman dan kenalanmu yang lain juga, ya!

Kami tunggu kehadiranmu. Tuhan Yesus memberkati! 🙌
`.trim());
      await page.locator('[aria-label="Send"]').click();

      // 8. Make sure the message is delivered
      // TODO: Sesuaikan teks yang ingin dicek (hasText) untuk menandai bahwa pesannya berhasil terkirim
      const message = page
        .getByTestId('msg-container')
        .filter({
            hasText: 'bit.ly/natal26youth',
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

      // Save the CSV back
      fs.writeFileSync(
        csvPath,
        allContacts.map(({ phone, status }) => `${phone},${status}`).join('\n') + '\n'
      );
      i++;
      if (i === CONTACT_TO_SEND) break;
    };
  } catch (e) {
    console.log("error: ", e, "\n");
  } finally {
    console.log("Total kontak terkirim: ", i);
  }

  // Disconnect without intentionally closing Edge.
  await browser.close();
})();

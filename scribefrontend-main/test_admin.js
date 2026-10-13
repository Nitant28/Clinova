const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  
  console.log('Navigating to admin login...');
  await page.goto('http://localhost:3000/admin/login');
  
  console.log('Filling credentials...');
  await page.click('button:has-text("Auto-fill Credentials")');
  await page.waitForTimeout(500);
  
  console.log('Submitting login...');
  await page.click('button[type="submit"]');
  
  console.log('Waiting for dashboard...');
  await page.waitForNavigation({ waitUntil: 'networkidle0' });
  
  console.log('Saving screenshot of dashboard...');
  await page.screenshot({ path: 'C:\\Users\\Shubh\\Downloads\\MediKiosk\\scribefrontend-main\\dashboard_screenshot.png', fullPage: true });
  
  console.log('Done.');
  await browser.close();
})();

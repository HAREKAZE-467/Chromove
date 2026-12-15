// SPDX-License-Identifier: GPL-3.0-only
// Exercise the visible mode switch before using a professional-only command.
export async function showProfessionalTools(page){
  const button=page.locator('#interface-mode');
  await button.waitFor();
  if(await page.locator('html[data-interface=simple]').count())await button.click();
  await page.locator('html[data-interface=professional]').waitFor({state:'attached'});
}

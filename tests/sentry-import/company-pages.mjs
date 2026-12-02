import { expect } from '@playwright/test';
import { openAlertDetails } from '../navigation.mjs';

export async function companyPages(page,origin,project) {
 const base=origin+'/projects/'+project;
 for(const j of [0,1,2,7,9]){
  const short='READER-'+(j+1);
  await page.goto(base+'/issues/'+short);
  await expect(page.getByText('Sentry '+short,{exact:true}).first()).toBeVisible();
  await expect(page.getByText(/Affected users in Sentry: 2/).first()).toBeVisible();
  const subscription=j%3===0?'Subscribed to this issue':j%3===1?'Unsubscribed from this issue':'No issue subscription';
  await expect(page.getByText(subscription,{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:/^(Unsubscribe|Subscribe)$/})).toHaveCount(0);
  if(j===0)await expect(page.getByText(/Assigned in Sentry: team · Atlas Studio/)).toBeVisible();
 }
 await page.goto(base+'/settings');
 const members=page.getByRole('region',{name:'Members',exact:true});
 await expect(members.locator('.data-row > div > p.muted').filter({hasText:'Active · awaiting first sign-in'})).toHaveCount(43);
 await members.locator('summary').filter({hasText:/^Imported roster and ownership$/}).click();
 await expect(members.getByText(/suspended in Sentry/)).toBeVisible();
 await page.goto(base+'/releases');
 await expect(page.getByRole('link',{name:'reader@2.1.0',exact:true})).toBeVisible();
 await page.goto(base+'/alerts');
 await page.getByRole('button',{name:'Rules',exact:true}).click();
 await openAlertDetails(page);
 await expect(page.getByRole('button',{name:'Edit rule First error · reader',exact:true})).toBeVisible();
}

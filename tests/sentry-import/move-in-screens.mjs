import { expect } from '@playwright/test';
import { launchBrowser } from '../browser-launch.mjs';

export async function checkScreens(app,state,link) {
 const browser=await launchBrowser();
 try {
  const moved=state.projects.find(project=>project.name==='Lantern Reader')??state.projects.find(project=>project.id.startsWith('sentry-'));
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900}});
   try {
    await context.route('https://spool.example/**',async route=>{
     const target=new URL(route.request().url());
     const response=await app.request(target.pathname+target.search,route.request().method(),undefined,
      target.pathname==='/auth/confirm'?{Cookie:''}:undefined);
     const headers=Object.fromEntries(response.headers);
     delete headers['content-encoding'];
     delete headers['content-length'];
     await route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
    });
    const page=await context.newPage();
    await page.goto('https://spool.example/projects/'+moved.id+'/settings');
    const members=page.getByRole('region',{name:'Members',exact:true});
    await members.getByText('Imported roster and ownership',{exact:true}).click();
    await expect(members.getByText(/suspended in Sentry/)).toBeVisible();
    await expect(members.getByText(/pending in Sentry/)).toBeVisible();
    await expect(members.getByText(/Active in Spool/).first()).toBeVisible();
    await members.getByText(/suspended in Sentry/).scrollIntoViewIfNeeded();
    await page.screenshot({path:'.rer/local/move-in-members-'+width+'.png'});
    await page.goto('https://spool.example/projects/'+moved.id+'/settings#settings-data');
    await page.getByRole('button',{name:'Details: Business imports',exact:true}).click();
    const disable=page.getByRole('button',{name:'Disable business imports'});
    await expect(disable).toBeVisible();
    await disable.scrollIntoViewIfNeeded();
    await page.screenshot({path:'.rer/local/move-in-settings-'+width+'.png'});
    const issue=state.issues.find(row=>row.project===moved.id);
    await page.goto('https://spool.example/projects/'+moved.id+'/issues/'+issue.id);
    await expect(page.getByText(/Sentry [A-Z]+-/).first()).toBeVisible();
    await page.screenshot({path:'.rer/local/move-in-issue-'+width+'.png'});
    await page.goto('https://spool.example/docs/sentry-move-in');
    await expect(page.getByRole('heading',{name:'Move in from Sentry',exact:true})).toBeVisible();
    await page.screenshot({path:'.rer/local/move-in-guide-'+width+'.png'});
    await page.goto('https://spool.example/auth/confirm?token='+link);
    await expect(page.getByRole('button',{name:/confirm|sign in/i})).toBeVisible();
    await page.screenshot({path:'.rer/local/move-in-confirm-'+width+'.png'});
   }finally{await context.close();}
  }
 }finally{await browser.close();}
}

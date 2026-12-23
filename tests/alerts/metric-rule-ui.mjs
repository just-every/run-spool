import assert from 'node:assert/strict';

/** A project-metric rule made in the form, and one made elsewhere: editing shows and keeps what was saved. */
export async function metricRuleUI(page, app, width) {
 const base = '/api/projects/web/alerting', name = `Metric rule ${width}`, field = label => page.getByLabel(label, { exact: true });
 const named = async wanted => { const rule = (await app.json(base + '/rules')).find(row => row.name === wanted); return { ...rule, config: JSON.parse(rule.config) }; };
 const save = async (button, method) => {
  const reply = page.waitForResponse(response => new URL(response.url()).pathname.startsWith(base + '/rules') && response.request().method() === method);
  await page.getByRole('button', { name: button, exact: true }).click();
  const response = await reply; assert.ok(response.ok(), `${button}: ${response.status()} ${await response.text()}`);
 };
 const filters = async () => { const more = page.locator('details.form-more').filter({ has: field('Environment') }); if (!await more.evaluate(element => element.open)) await more.locator('summary').click(); };
 const edit = async wanted => { await page.getByRole('button', { name: `Edit rule ${wanted}`, exact: true }).click(); await filters(); };

 await field('Rule scope').selectOption('metric');
 await field('Rule name').fill(name); await page.getByRole('combobox', { name: 'Destination', exact: true }).selectOption('mail-v1');
 await field('Enabled').uncheck(); await filters();
 await field('Allowed tag keys').fill('tenant'); await field('Tag tenant').fill('acme');
 await save('Create rule', 'POST');
 const made = await named(name);
 assert.deepEqual([made.config.aggregate, made.config.query], ['count', { tags: { tenant: { op: 'eq', value: 'acme' } } }], 'a metric rule with a tag that equals a value is saved');
 await edit(name);
 assert.deepEqual([await field('tenant comparison').inputValue(), await field('Tag tenant').inputValue()], ['eq', 'acme']);
 await save('Save rule', 'PUT');
 assert.deepEqual((await named(name)).config, made.config, 'saving an unchanged edit changes nothing');

 // An agent or an import can save what the form did not offer.
 const other = `Slow checkout ${width}`, triggers = [{ label: 'critical', alertThreshold: 900 }], post = (name, config) => app.json(base + '/rules', 'POST', { name, enabled: false, channel: made.channel, destination: 'mail-v1', kinds: ['metric'], windowMs: 600000, threshold: 10, config: { metric: 'aggregate', filters: {}, thresholdType: 'above', triggers, resolveThreshold: null, tagKeys: [], ...config } });
 await post(other, { dataset: 'transactions', aggregate: 'p95_duration', query: { transaction: { op: 'prefix', value: '/v1/checkout' } } });
 await post(`Affected ${width}`, { dataset: 'errors', aggregate: 'users', query: { tags: {} } });
 await page.getByRole('button', { name: 'Refresh alerts', exact: true }).click();
 for (const [wanted, shown] of [[other, { 'Project metric': 'p95_duration', 'Transaction comparison': 'prefix', 'Transaction pattern': '/v1/checkout' }], [`Affected ${width}`, { 'Project metric': 'users' }]]) {
  const before = await named(wanted); await edit(wanted);
  for (const [label, value] of Object.entries({ ...shown, 'Critical threshold': '900', 'Warning threshold (optional)': '', 'Resolve threshold (optional)': '' })) assert.equal(await field(label).inputValue(), value, `${wanted}: ${label}`);
  await save('Save rule', 'PUT');
  assert.deepEqual((await named(wanted)).config, before.config, `${wanted} keeps its measure and condition`);
 }
}

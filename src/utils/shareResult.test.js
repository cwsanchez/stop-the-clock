import { shareResult, SHARE_FEEDBACK } from './shareResult';

const blob = new Blob(['png'], { type: 'image/png' });
const args = { text: 'hello', title: 'Stop the Clock!', blob, fileName: 'card.png' };

function abortError() {
  const e = new Error('cancelled');
  e.name = 'AbortError';
  return e;
}

test('shares the image file when canShare allows files', async () => {
  const nav = { share: jest.fn().mockResolvedValue(), canShare: jest.fn(() => true) };
  await expect(shareResult(args, { navigator: nav })).resolves.toBe('shared');
  const data = nav.share.mock.calls[0][0];
  expect(data.files).toHaveLength(1);
  expect(data.files[0].name).toBe('card.png');
  expect(data.text).toBe('hello');
});

test('shares text when files are not shareable (or there is no image)', async () => {
  const nav = { share: jest.fn().mockResolvedValue(), canShare: jest.fn(() => false) };
  await expect(shareResult(args, { navigator: nav })).resolves.toBe('shared');
  expect(nav.share).toHaveBeenCalledWith({ text: 'hello', title: 'Stop the Clock!' });

  const noCanShare = { share: jest.fn().mockResolvedValue() };
  await expect(shareResult({ ...args, blob: null }, { navigator: noCanShare })).resolves.toBe('shared');
  expect(noCanShare.share.mock.calls[0][0].files).toBeUndefined();
});

test('closing the share sheet is "cancelled": no copy, no download, no error message', async () => {
  const nav = {
    share: jest.fn().mockRejectedValue(abortError()),
    canShare: () => true,
    clipboard: { writeText: jest.fn() },
  };
  await expect(shareResult(args, { navigator: nav })).resolves.toBe('cancelled');
  expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  expect(SHARE_FEEDBACK.cancelled).toBe('');
});

test('a share that fails for another reason falls back to the clipboard', async () => {
  const nav = {
    share: jest.fn().mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' })),
    clipboard: { writeText: jest.fn().mockResolvedValue() },
  };
  await expect(shareResult(args, { navigator: nav })).resolves.toBe('copied');
  expect(nav.clipboard.writeText).toHaveBeenCalledWith('hello');
});

test('no share sheet: copies the text', async () => {
  const nav = { clipboard: { writeText: jest.fn().mockResolvedValue() } };
  await expect(shareResult(args, { navigator: nav })).resolves.toBe('copied');
  expect(SHARE_FEEDBACK.copied).toBe('Copied!');
});

test('no share sheet or clipboard: downloads the PNG', async () => {
  jest.useFakeTimers();
  const url = { createObjectURL: jest.fn(() => 'blob:card'), revokeObjectURL: jest.fn() };
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await expect(shareResult(args, { navigator: {}, document, URL: url })).resolves.toBe('downloaded');
  expect(url.createObjectURL).toHaveBeenCalledWith(blob);
  const anchor = click.mock.instances[0];
  expect(anchor.download).toBe('card.png');
  expect(document.querySelector('a[download]')).toBeNull(); // cleaned up
  jest.runAllTimers();
  expect(url.revokeObjectURL).toHaveBeenCalledWith('blob:card');
  expect(SHARE_FEEDBACK.downloaded).toBe('Saved image');
  click.mockRestore();
  jest.useRealTimers();
});

test('nothing available (no image either): "failed"', async () => {
  await expect(shareResult({ ...args, blob: null }, { navigator: {}, document })).resolves.toBe('failed');
});

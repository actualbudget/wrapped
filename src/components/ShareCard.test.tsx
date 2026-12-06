import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { createMockWrappedData } from '../test-utils/mockData';
import { render, screen, fireEvent, waitFor } from '../test-utils/test-utils';
import { ShareCard } from './ShareCard';

describe('ShareCard', () => {
  beforeEach(() => {
    // jsdom has no canvas implementation
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
    HTMLCanvasElement.prototype.toBlob = vi.fn(function (callback: BlobCallback) {
      callback(new Blob(['png'], { type: 'image/png' }));
    });
    URL.createObjectURL = vi.fn(() => 'blob:card');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'canShare');
  });

  it('shows the preview, the hide-amounts option and a download button', () => {
    render(<ShareCard data={createMockWrappedData({ year: 2026 })} />);

    expect(screen.getByRole('img', { name: /Summary card for 2026/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Hide amounts')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Download image' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
  });

  it('downloads the card as a PNG named after the year', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<ShareCard data={createMockWrappedData({ year: 2026 })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Download image' }));

    await waitFor(() => expect(click).toHaveBeenCalled());
    const file = vi.mocked(URL.createObjectURL).mock.calls[0][0] as File;
    expect(file.name).toBe('actual-wrapped-2026.png');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:card');
  });

  it('offers the system share sheet where files can be shared', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    render(<ShareCard data={createMockWrappedData({ year: 2026 })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Share' }));

    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0].files[0].name).toBe('actual-wrapped-2026.png');
  });

  it('redraws when amounts are hidden', () => {
    render(<ShareCard data={createMockWrappedData({ year: 2026 })} />);
    const draws = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.calls.length;

    fireEvent.click(screen.getByLabelText('Hide amounts'));

    expect(screen.getByLabelText('Hide amounts')).toBeChecked();
    expect(vi.mocked(HTMLCanvasElement.prototype.getContext).mock.calls.length).toBeGreaterThan(
      draws,
    );
  });
});

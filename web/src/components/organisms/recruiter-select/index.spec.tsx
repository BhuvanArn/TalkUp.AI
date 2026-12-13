import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RecruiterSelectPage } from './index';

describe('RecruiterSelectPage', () => {
  it('keeps the start button disabled until a recruiter is chosen', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    render(<RecruiterSelectPage onStart={onStart} />);

    const start = screen.getByRole('button', { name: /start the simulation/i });
    expect(start).toBeDisabled();
    expect(
      screen.getByRole('radio', { name: /Sophie Martin/i }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: /Louis Moreau/i }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: /Marc Bernard/i }),
    ).not.toBeChecked();

    await user.click(screen.getByRole('radio', { name: /Louis Moreau/i }));

    expect(start).toBeEnabled();
    expect(onStart).not.toHaveBeenCalled();

    await user.click(start);
    expect(onStart).toHaveBeenCalledWith('louis-moreau');
  });

  it('draws one of the three recruiters when the random card starts', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<RecruiterSelectPage onStart={onStart} />);

    await user.click(screen.getByRole('radio', { name: /random recruiter/i }));
    await user.click(
      screen.getByRole('button', { name: /start the simulation/i }),
    );

    expect(onStart).toHaveBeenCalledWith('sophie-martin');

    random.mockReturnValue(0.99);
    await user.click(
      screen.getByRole('button', { name: /start the simulation/i }),
    );
    expect(onStart).toHaveBeenCalledWith('marc-bernard');
    random.mockRestore();
  });
});

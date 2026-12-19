import useTaliChangesStore from '@/stores/useTaliChangesStore';
import { EVENT_COLORS } from '@/utils/eventColors';
import { render, screen } from '@testing-library/react';

import CalendarTableEventItem from './CalendarTableEventItem';

describe('CalendarTableEventItem', () => {
  afterEach(() => {
    useTaliChangesStore.setState({ live: {} });
  });

  it('renders title and applies color styles when color is a name', () => {
    const { container } = render(
      <CalendarTableEventItem title="Interview" subtitle={''} color="blue" />,
    );

    expect(screen.getByText('Interview')).toBeInTheDocument();

    const root = container.firstChild as HTMLElement;
    // Inline background and borderTop styles should match the color data
    expect(root).toHaveStyle(`background: ${EVENT_COLORS.blue.background}`);
    expect(root).toHaveStyle(
      `border-top: 2px solid ${EVENT_COLORS.blue.border}`,
    );
  });

  it('renders subtitle when provided', () => {
    render(
      <CalendarTableEventItem
        title="Interview"
        subtitle={'Amazon Web'}
        color="green"
      />,
    );

    expect(screen.getByText('Interview')).toBeInTheDocument();
    expect(screen.getByText('Amazon Web')).toBeInTheDocument();
  });

  it('renders time range when start and end times are provided', () => {
    render(
      <CalendarTableEventItem
        title="Interview"
        subtitle={''}
        color="purple"
        startHour={9}
        startMinute={5}
        endHour={10}
        endMinute={15}
      />,
    );

    // Format used in component: 'H:mm'
    expect(screen.getByText('9:05 to 10:15')).toBeInTheDocument();
  });

  it('accepts a hex color and uses matching color data', () => {
    const hex = EVENT_COLORS.blue.hex;
    const { container } = render(
      <CalendarTableEventItem title="Interview" subtitle={''} color={hex} />,
    );

    const root = container.firstChild as HTMLElement;
    // Should map the hex to the blue color entry
    expect(root).toHaveStyle(`background: ${EVENT_COLORS.blue.background}`);
    expect(root).toHaveStyle(
      `border-top: 2px solid ${EVENT_COLORS.blue.border}`,
    );
  });

  it('shows the title before the Tali tag, for a short event to name itself', () => {
    useTaliChangesStore.setState({ live: { 'agenda_event:e1': 'created' } });
    render(
      <CalendarTableEventItem
        id="e1"
        title="Interview"
        subtitle=""
        color="blue"
      />,
    );

    const tag = screen.getByText('Added by Tali');
    expect(
      screen.getByText('Interview').compareDocumentPosition(tag) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

export {};

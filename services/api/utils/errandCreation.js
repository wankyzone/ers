export function parseErrandCreationInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'Invalid input' };
  }

  const { title, description, pickup_location, delivery_location, additional_instructions, price } = value;

  if (typeof title !== 'string' || !title.trim()) {
    return { ok: false, error: 'A title is required' };
  }

  if (typeof description !== 'string' || !description.trim()) {
    return { ok: false, error: 'A description is required' };
  }

  if (typeof pickup_location !== 'string' || !pickup_location.trim()) {
    return { ok: false, error: 'A pickup location is required' };
  }

  if (typeof delivery_location !== 'string' || !delivery_location.trim()) {
    return { ok: false, error: 'A delivery location is required' };
  }

  if (
    typeof price !== 'number' ||
    !Number.isSafeInteger(price) ||
    price <= 0
  ) {
    return { ok: false, error: 'Price must be a positive whole number' };
  }

  if (
    additional_instructions !== undefined &&
    additional_instructions !== null &&
    typeof additional_instructions !== 'string'
  ) {
    return { ok: false, error: 'Additional instructions must be text' };
  }

  return {
    ok: true,
    data: {
      title: title.trim(),
      description: description.trim(),
      pickup_location: pickup_location.trim(),
      delivery_location: delivery_location.trim(),
      additional_instructions:
        typeof additional_instructions === 'string' &&
        additional_instructions.trim()
          ? additional_instructions.trim()
          : null,
      price,
    },
  };
}

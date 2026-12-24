"use client";

import { useRef, useState, type FormEvent } from "react";

type CreatedErrand = {
  id: string;
  status: string;
  escrow_status: string;
};

type ErrandResponse = CreatedErrand & {
  error?: string;
  message?: string;
};

const fieldClass =
  "mt-2 min-h-12 w-full rounded-xl border border-white/15 bg-[#111a15] px-4 py-3 text-base text-white placeholder:text-white/35 focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30 disabled:opacity-60";

export default function ErrandForm() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pickupLocation, setPickupLocation] = useState("");
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [instructions, setInstructions] = useState("");
  const [price, setPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdErrand, setCreatedErrand] = useState<CreatedErrand | null>(null);
  const pendingRequest = useRef<{ fingerprint: string; key: string } | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setCreatedErrand(null);

    const numericPrice = Number(price);
    if (!Number.isSafeInteger(numericPrice) || numericPrice <= 0) {
      setError("Enter a positive whole-number price.");
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim(),
      pickup_location: pickupLocation.trim(),
      delivery_location: deliveryLocation.trim(),
      additional_instructions: instructions.trim() || null,
      price: numericPrice,
    };
    const fingerprint = JSON.stringify(payload);
    const attempt =
      pendingRequest.current?.fingerprint === fingerprint
        ? pendingRequest.current
        : { fingerprint, key: crypto.randomUUID() };
    pendingRequest.current = attempt;

    setSubmitting(true);
    try {
      const response = await fetch("/api/errands", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": attempt.key,
        },
        body: JSON.stringify(payload),
      });

      let result: ErrandResponse;
      try {
        result = await response.json();
      } catch {
        setError("The errand service returned an invalid response. You can retry safely.");
        return;
      }

      if (!response.ok) {
        setError(result.error ?? result.message ?? "Unable to create errand.");
        return;
      }

      if (typeof result.id !== "string") {
        setError("The errand service returned an invalid response. You can retry safely.");
        return;
      }

      setCreatedErrand({
        id: result.id,
        status: result.status,
        escrow_status: result.escrow_status,
      });
      pendingRequest.current = null;
      setTitle("");
      setDescription("");
      setPickupLocation("");
      setDeliveryLocation("");
      setInstructions("");
      setPrice("");
    } catch (requestError) {
      if (!(requestError instanceof Error)) throw requestError;
      setError("A connection problem prevented the request. You can retry safely.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8">
      <h2 className="text-xl font-bold">Create an errand</h2>
      <p className="mt-2 text-sm text-white/55">
        Describe the task, where it starts and ends, and your total errand price.
      </p>

      <form onSubmit={submit} className="mt-6 max-w-2xl space-y-4">
        <div>
          <label htmlFor="errand-title" className="text-sm font-semibold text-white/85">
            Short title
          </label>
          <input
            id="errand-title"
            name="title"
            required
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={fieldClass}
            disabled={submitting}
          />
        </div>

        <div>
          <label htmlFor="errand-description" className="text-sm font-semibold text-white/85">
            Errand description
          </label>
          <textarea
            id="errand-description"
            name="description"
            required
            rows={4}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={fieldClass}
            disabled={submitting}
          />
        </div>

        <div>
          <label htmlFor="pickup-location" className="text-sm font-semibold text-white/85">
            Pickup location
          </label>
          <input
            id="pickup-location"
            name="pickup_location"
            autoComplete="street-address"
            required
            value={pickupLocation}
            onChange={(event) => setPickupLocation(event.target.value)}
            className={fieldClass}
            disabled={submitting}
          />
        </div>

        <div>
          <label htmlFor="delivery-location" className="text-sm font-semibold text-white/85">
            Delivery location
          </label>
          <input
            id="delivery-location"
            name="delivery_location"
            required
            value={deliveryLocation}
            onChange={(event) => setDeliveryLocation(event.target.value)}
            className={fieldClass}
            disabled={submitting}
          />
        </div>

        <div>
          <label htmlFor="errand-instructions" className="text-sm font-semibold text-white/85">
            Additional instructions <span className="font-normal text-white/45">(optional)</span>
          </label>
          <textarea
            id="errand-instructions"
            name="additional_instructions"
            rows={3}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            className={fieldClass}
            disabled={submitting}
          />
        </div>

        <div>
          <label htmlFor="errand-price" className="text-sm font-semibold text-white/85">
            Total errand price (NGN)
          </label>
          <input
            id="errand-price"
            name="price"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            required
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            className={fieldClass}
            disabled={submitting}
          />
          <p className="mt-2 text-xs text-white/45">
            Your wallet must have enough available balance to place this errand.
          </p>
        </div>

        {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
        {createdErrand && (
          <p role="status" className="text-sm text-[#a5f2bd]">
            Errand {createdErrand.id} created. Status: {createdErrand.status}; escrow:{" "}
            {createdErrand.escrow_status}.
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 rounded-full bg-[#19c963] px-5 py-2 text-sm font-bold text-[#07110b] disabled:opacity-60"
        >
          {submitting ? "Creating errand…" : "Create errand"}
        </button>
      </form>
    </section>
  );
}

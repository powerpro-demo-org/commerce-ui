"use memo";

import { useState } from "react";
import { formatMoney } from "@core/format";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { AccountOrderPageProps } from "@template";
import { ChannelBadge, ManagedOnChannel } from "../order/channel-badge";
import { OrderDetails } from "../order/order-details";

const STATUS_LABEL: Record<string, string> = { pending: "Processing", completed: "Completed", canceled: "Canceled" };

const PAYMENT_LABEL: Record<string, string> = {
	not_paid: "Not paid",
	authorized: "Payment authorized",
	canceled: "Payment canceled",
	captured: "Paid",
	partially_refunded: "Partially refunded",
	refunded: "Refunded",
	awaiting_settlement: "Paid",
	settled: "Paid",
};

export function BotanicalAccountOrder({ order, actions }: AccountOrderPageProps) {
	const href = useMarketHref();
	const placed = new Date(order.placedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
	return (
		<div className="mx-auto max-w-3xl px-4 py-16">
			<StorefrontLink href={href("/account")} className="text-muted-foreground text-sm hover:underline">
				← Your account
			</StorefrontLink>
			<h1 className="font-display text-heading mt-4 text-4xl md:text-5xl">
				Order #{order.displayId} <ChannelBadge channel={order.channel} />
			</h1>
			<p className="text-muted-foreground mt-3">
				Placed {placed} · {STATUS_LABEL[order.status] ?? order.status} · {PAYMENT_LABEL[order.payment.status] ?? order.payment.status}
				{order.payment.status === "partially_refunded" || order.payment.status === "refunded" ? (
					<span>
						{" "}
						({formatMoney(order.payment.refunded, order.region.currencyCode)} back to you)
					</span>
				) : null}
			</p>
			<CancelOrder order={order} actions={actions} />
			<OrderDetails order={order} />
		</div>
	);
}

type CancelState = "marketplace" | "requested" | "available" | "unavailable";

/** Where canceling this order stands for the shopper. Marketplace orders are canceled on the marketplace. */
function cancelStateOf(order: AccountOrderPageProps["order"]): CancelState {
	if (order.channel.orderManagedBy === "channel") return "marketplace";
	if (order.status === "pending" && order.cancelRequestedAt) return "requested";
	if (order.cancelable) return "available";
	return "unavailable";
}

/** Asking to cancel (a confirm step first), or where that ask stands. The store's order process does the canceling. */
function CancelOrder({ order, actions }: AccountOrderPageProps) {
	switch (cancelStateOf(order)) {
		case "marketplace":
			return <ManagedOnChannel channel={order.channel} />;
		case "requested":
			return <CancelRequestedNote />;
		case "available":
			return <CancelPrompt order={order} actions={actions} />;
		case "unavailable":
			return null;
	}
}

function CancelRequestedNote() {
	return (
		<p role="status" className="bg-muted mt-6 rounded-sm px-4 py-3 text-sm">
			You asked to cancel this order. We've received your request and will let you know by email.
		</p>
	);
}

/** "Cancel order" first, then the confirm step; the last failure under them. */
function CancelPrompt({ order, actions }: AccountOrderPageProps) {
	const [confirming, setConfirming] = useState(false);
	return (
		<div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
			{confirming && <ConfirmCancel order={order} actions={actions} onKeep={() => setConfirming(false)} />}
			{!confirming && (
				<button type="button" onClick={() => setConfirming(true)} className="text-muted-foreground hover:text-foreground underline">
					Cancel order
				</button>
			)}
			{actions.error && (
				<span role="alert" className="text-destructive w-full">
					{actions.error}
				</span>
			)}
		</div>
	);
}

function ConfirmCancel({ order, actions, onKeep }: AccountOrderPageProps & { onKeep(): void }) {
	// Captured already (it waits a little before it is handed over for shipping): canceling refunds it in full.
	const money = order.payment.status === "captured" ? "You'll get a full refund." : "Nothing will be charged.";
	return (
		<>
			<span>Cancel this order? {money}</span>
			<button type="button" disabled={actions.busy} onClick={actions.requestCancel} className="bg-primary text-primary-foreground rounded-pill h-9 px-4 font-semibold disabled:opacity-50">
				Yes, cancel it
			</button>
			<button type="button" disabled={actions.busy} onClick={onKeep} className="hover:underline disabled:opacity-50">
				Keep it
			</button>
		</>
	);
}

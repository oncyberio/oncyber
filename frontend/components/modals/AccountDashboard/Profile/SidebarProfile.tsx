import { useId, useState } from "react";
import { CloudinaryNextImage } from "@components/CloudinaryNextImage";
import { useCyberTranslation } from "@components/context/I18nContext";
import type { UseAssetsData } from "@components/hooks/useAssets";
import UploaderAvatar from "@components/modals/Profile/UploaderAvatar";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "@styles/brand";
import ProfilePortrait from "@ui/components/ProfilePortrait";
import InlineError from "@ui/components/InlineError";
import styled from "styled-components";
import { actionTokens as action, baseTokens as base } from "@styles/tokens";

type Photo = {
    image_preview_url: string;
    contract_address: string;
    token_id: string;
    name?: string;
};

type Collection = {
    wallets: string[];
    wallet: string;
    setWallet(address: string): void;
    assets: Photo[];
    status?: UseAssetsData["state"];
    selected: string;
    onSelect(index: number): void;
};

type Props = {
    photo: string;
    onUpload(url: string): void;
    collection: Collection;
    choosing: boolean;
    setChoosing(open: boolean): void;
    username: string;
    guestLabel?: string;
    setUsername(value: string): void;
    description: string;
    setDescription(value: string): void;
    loading: boolean;
    error: string;
    onSave(): void;
    onCancel(): void;
};

const bioLimit = 49;
const firstPage = 8;

export default function SidebarProfile({
    photo,
    onUpload,
    collection,
    choosing,
    setChoosing,
    username,
    guestLabel,
    setUsername,
    description,
    setDescription,
    loading,
    error,
    onSave,
    onCancel,
}: Props) {
    const { t } = useCyberTranslation();
    const region = useId();
    const [uploading, setUploading] = useState(false);
    const busy = loading || uploading;

    return (
        <Editor data-inline>
            <UploaderAvatar
                currentAvatar={photo}
                onImageReady={onUpload}
                onBusyChange={setUploading}
                renderPicker={(pick, pending) => (
                    <div className="picture">
                        <ProfilePortrait className="photo" src={photo} />
                        <div className="choices">
                            <ActionButton
                                $shape="pill"
                                onClick={pick}
                                disabled={loading || pending}
                            >
                                <svg
                                    width="17"
                                    height="17"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    fill="none"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth="1.7"
                                    aria-hidden="true"
                                >
                                    <path d="M12 15V3m-5 5 5-5 5 5M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
                                </svg>
                                {pending ? t("Uploading…") : t("Upload photo")}
                            </ActionButton>
                            {collection.wallets.length > 0 && (
                                <button
                                    type="button"
                                    className="disclosure"
                                    aria-expanded={choosing}
                                    aria-controls={
                                        choosing ? region : undefined
                                    }
                                    disabled={loading || pending}
                                    onClick={() => setChoosing(!choosing)}
                                >
                                    {t("Choose NFT")}
                                    <Icon name="chevron" size={16} />
                                </button>
                            )}
                        </div>
                    </div>
                )}
            />
            {choosing && (
                <PhotoCollection {...collection} region={region} busy={busy} />
            )}
            <form
                id="account-inline-profile"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (!busy) onSave();
                }}
            >
                <label>
                    {t`USERNAME`}
                    <span className="handle">
                        <span aria-hidden="true">@</span>
                        <input
                            autoFocus
                            value={username}
                            autoCapitalize="none"
                            spellCheck={false}
                            autoComplete="off"
                            disabled={loading}
                            maxLength={18}
                            placeholder={guestLabel ?? t("Username")}
                            onChange={(event) =>
                                setUsername(
                                    event.target.value
                                        .replace(/^@/, "")
                                        .toLowerCase()
                                )
                            }
                        />
                    </span>
                </label>
                <label>
                    <span className="bio-label">
                        {t`SHORT_DESCRIPTION`}
                        <span aria-hidden="true">
                            {description.length}/{bioLimit}
                        </span>
                    </span>
                    <textarea
                        rows={3}
                        value={description}
                        maxLength={bioLimit}
                        disabled={loading}
                        onChange={(event) => setDescription(event.target.value)}
                    />
                </label>
                <InlineError message={error} />
                <div className="actions">
                    <ActionButton
                        $shape="pill"
                        $variant="white"
                        type="submit"
                        disabled={busy}
                    >
                        {loading ? t("Saving…") : t("Save")}
                    </ActionButton>
                    <ActionButton
                        $shape="pill"
                        onClick={onCancel}
                        disabled={loading}
                    >
                        {t("Cancel")}
                    </ActionButton>
                </div>
            </form>
        </Editor>
    );
}

function PhotoCollection({
    wallets,
    wallet,
    setWallet,
    assets,
    status,
    selected,
    onSelect,
    region,
    busy,
}: Collection & { region: string; busy: boolean }) {
    const { t } = useCyberTranslation();
    const [more, setMore] = useState(false);
    return (
        <section
            id={region}
            className="collection"
            aria-label={t("Choose NFT")}
        >
            {wallets.length > 1 && (
                <label>
                    {t("Wallet")}
                    <select
                        value={wallet}
                        disabled={busy}
                        onChange={(event) => {
                            setMore(false);
                            setWallet(event.target.value);
                        }}
                    >
                        {wallets.map((address) => (
                            <option key={address} value={address}>
                                {address.length > 18
                                    ? `${address.slice(0, 8)}…${address.slice(
                                          -6
                                      )}`
                                    : address}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {assets.length === 0 ? (
                <span role="status">
                    {status === "LoadinError"
                        ? t("Couldn’t load NFTs.")
                        : status === "LoadingSuccess"
                        ? t("No NFTs in this wallet")
                        : t("Loading NFTs…")}
                </span>
            ) : (
                <div className="collection-grid">
                    {assets
                        .slice(0, more ? assets.length : firstPage)
                        .map((asset, index) => {
                            const id = `${asset.contract_address}/${asset.token_id}`;
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    aria-pressed={selected === id}
                                    aria-label={
                                        asset.name || `NFT #${asset.token_id}`
                                    }
                                    disabled={busy}
                                    onClick={() => onSelect(index)}
                                >
                                    <CloudinaryNextImage
                                        width={80}
                                        height={80}
                                        src={
                                            asset.image_preview_url ||
                                            "/images/opensea-black.png"
                                        }
                                        alt=""
                                    />
                                </button>
                            );
                        })}
                </div>
            )}
            {assets.length > firstPage && (
                <button
                    className="disclosure"
                    type="button"
                    aria-expanded={more}
                    onClick={() => setMore(!more)}
                >
                    {more ? t`SHOW_LESS` : t`SHOW_MORE`}
                    <Icon name="chevron" size={16} />
                </button>
            )}
        </section>
    );
}

const Editor = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
    color: var(--oc-ink);
    font: 400 16px/1.35 var(--oc-font);
    letter-spacing: -0.015em;

    .picture {
        display: flex;
        align-items: center;
        gap: clamp(16px, 4vw, 24px);
        width: 100%;
    }
    .picture .photo {
        width: clamp(72px, 20vw, 88px);
        height: auto;
        aspect-ratio: 1;
        outline: 1px solid var(--oc-line);
    }
    .choices {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }
    .choices > button,
    .disclosure {
        font-size: 14px;
        min-height: 40px;
        letter-spacing: -0.015em;
    }
    .disclosure {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 0 12px;
        background: transparent;
        font-weight: 500;
        font-family: var(--oc-font);
        border: 0;
        border-radius: ${action.radius.pill}px;
        color: var(--oc-secondary);
        cursor: pointer;
    }
    .disclosure:hover,
    .disclosure[aria-expanded="true"] {
        color: var(--oc-ink);
    }
    .disclosure[aria-expanded="true"] svg {
        transform: rotate(180deg);
    }
    form,
    label,
    .collection {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 20px;
    }
    label {
        gap: 8px;
        font-weight: 500;
        letter-spacing: -0.025em;
    }
    .bio-label,
    .handle {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }
    .bio-label span {
        color: var(--oc-muted);
        font: 400 13px/1.3 var(--oc-font);
        font-variant-numeric: tabular-nums;
    }
    .handle,
    textarea,
    select,
    input {
        box-sizing: border-box;
        min-width: 0;
        width: 100%;
        color: var(--oc-ink);
        font: 400 16px/1.4 var(--oc-font);
        letter-spacing: -0.015em;
    }
    .handle,
    textarea,
    select {
        padding: 13px 15px;
        border: 1px solid var(--oc-line);
        border-radius: var(--oc-radius-card);
        background: ${base.color.line.subtle};
    }
    .handle {
        gap: 3px;
        color: var(--oc-muted);
    }
    input {
        padding: 0;
        outline: none;
        border: 0;
        background: transparent;
    }
    textarea {
        resize: none;
    }
    .handle:focus-within,
    textarea:focus,
    select:focus {
        outline: none;
        border-color: ${base.color.line.selected};
    }
    /* The field around it lights up instead. */
    &&& .handle input:focus-visible {
        outline: none;
    }
    button:focus-visible {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    .collection {
        gap: 14px;
    }
    .collection > button {
        justify-self: center;
    }
    .collection label {
        grid-template-columns: auto minmax(0, 1fr);
        align-items: center;
        gap: 18px;
    }
    select {
        padding: 10px 12px;
        border-radius: var(--oc-radius-control);
        color-scheme: dark;
    }
    .collection-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
    }
    .collection-grid button {
        appearance: none;
        position: relative;
        display: block;
        width: 100%;
        aspect-ratio: 1;
        padding: 0;
        background: var(--oc-surface);
        border: none;
        border-radius: 18%;
        cursor: pointer;
    }
    .collection-grid button:hover:not(:disabled) {
        outline: 2px solid ${base.color.line.selected};
        outline-offset: 3px;
    }
    .collection-grid button[aria-pressed="true"] {
        box-shadow: 0 0 0 3px var(--oc-panel), 0 0 0 5px var(--oc-ink);
    }
    .collection-grid img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: inherit;
    }
    .actions {
        margin-top: 6px;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }
    .actions button {
        min-height: 48px;
        padding-inline: 8px;
        font-size: 16px;
        letter-spacing: -0.02em;
    }
`;

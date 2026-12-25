import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";

// Use the same agent marks as /about. Masking keeps all three monochrome.
const cloudMark = "url(/icons/cloud.svg) center / contain no-repeat";
const agentMarks = [
    "url(/docs/agents/claude.svg) left center / 28% 100% no-repeat",
    "url(/docs/agents/codex.svg) center / 28% 100% no-repeat",
    "url(/docs/agents/cursor.svg) right center / 28% 100% no-repeat",
].join(", ");

const Marks = styled.i<{ $cloud: boolean }>`
    display: inline-block;
    width: ${({ $cloud }) => ($cloud ? "1.1em" : "3.1em")};
    height: ${({ $cloud }) => ($cloud ? "1.1em" : "0.88em")};
    background: ${base.color.white};
    -webkit-mask: ${({ $cloud }) => ($cloud ? cloudMark : agentMarks)};
    mask: ${({ $cloud }) => ($cloud ? cloudMark : agentMarks)};
`;

export default function MakerIcons({ cloud }: { cloud: boolean }) {
    return <Marks $cloud={cloud} aria-hidden="true" />;
}

// Rendering the world's Start controls should never sign in, contact the
// friends service or load the browser's account API during a component test.
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({
        authenticated: false,
        isAnonymous: true,
        isSignedIn: false,
    }),
}));
export {};

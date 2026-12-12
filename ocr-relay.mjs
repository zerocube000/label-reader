// Model assets are built and deployed with the website. No runtime external relay.
export default {fetch(request,env){return env.ASSETS.fetch(request);}};

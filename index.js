const express = require('express');
const cors = require('cors');
require('dotenv').config();
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");


const app = express();
const port = process.env.PORT || 5000;
//    


    app.use(cors({
    origin: "https://auth-d5867.web.app",
    credentials: true
}));


console.log(process.env.JWT_SECRET)
app.use(express.json()); 
app.use(cookieParser());

app.get('/', (req, res) => {
    res.send('Server is running 🚀');
});


const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const uri = `mongodb+srv://${process.env.User_DB}:${process.env.User_Pass}@cluster0.bivfzjm.mongodb.net/?appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});


const stripe = require('stripe')(process.env.PAYMENT_GATEWAY_KEY);
async function run() {
  try {
     await client.connect();
     const database = client.db("easy-martDB");
const productCollection = database.collection("products");
const cartCollection=database.collection('carts')
const orderCollection=database.collection('orders')
const userCollection=database.collection('users')

//  app.get('/products',async(req,res)=>{
//  const result=await productCollection.find().toArray()
//  res.send(result) 
//  })
 app.get("/products", async (req, res) => {
  const category = req.query.category;
  const search = req.query.search;
  const page = parseInt(req.query.page) || 1;   // default page 1
  const limit = parseInt(req.query.limit) || 12; // per page 12 items

  const skip = (page - 1) * limit;

  let query = {};

  /* Category Filter */
  if (category && category !== "all") {
    query.category = category;
  }

  /*  Search Filter */
  if (search) {
    query.name = {
      $regex: search,
      $options: "i"
    };
  }

  const totalProducts = await productCollection.countDocuments(query);

  const products = await productCollection
    .find(query)
    .skip(skip)
    .limit(limit)
    .toArray();

  res.send({
    products,
    totalProducts
  });
});


const verifyToken = (req, res, next) => {

    const token = req.cookies?.accessToken;
console.log(token)
    if (!token) return res.status(401).send("Unauthorized");

    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {

        if (err) return res.status(403).send("Forbidden");

        req.user = decoded;
        next();
    });
};

const verifyAdmin = (req, res, next) => {
console.log(req.user)
    if (req.user.role !== "admin") {
        return res.status(403).send("Admin only");
    }

    next();
};

//post products
app.post("/products", verifyToken, verifyAdmin, async (req, res) => {
  const product = req.body;

  const result = await productCollection.insertOne(product);

  res.send(result);
});

app.get("/products/:id", async (req, res) => {
  const id = req.params.id;

  const result = await productCollection.findOne({
    _id: new ObjectId(id)
  });

  res.send(result);
});

// update product
app.put("/products/:id", verifyToken, verifyAdmin, async (req, res) => {
  try {
    const id = req.params.id;

    const { _id, ...productData } = req.body; // ⭐ Remove _id

    const filter = { _id: new ObjectId(id) };

    const updateDoc = {
      $set: productData
    };

    const result = await productCollection.updateOne(filter, updateDoc);

    res.send(result);

  } catch (error) {
    console.log(error);
    res.status(500).send({ message: "Update failed" });
  }
});

//delete product
app.delete("/products/:id", verifyToken, verifyAdmin, async (req, res) => {
  const id = req.params.id;

  const result = await productCollection.deleteOne({
    _id: new ObjectId(id),
  });

  res.send(result);
});

app.post("/carts", async (req, res) => {

  try {

    const cartInfo = req.body;

    const filter = {
      userId: cartInfo.userId,
      productId: cartInfo.productId
    };

    const updateDoc = {
      $set: cartInfo
    };

    const result = await cartCollection.updateOne(
      filter,
      updateDoc,
      { upsert: true }
    );

  res.send({
  success: true
});

  } catch (error) {

    res.status(500).send({ message: "Cart Insert Failed" });

  }

});


app.get("/carts/:email",verifyToken, async (req, res) => {

  const email = req.params.email;

  const result = await cartCollection.find({
    userId: email
  }).toArray();

  res.send(result);

});
app.get("/cart-count/:email",verifyToken, async (req, res) => {

  const email = req.params.email;

  const count = await cartCollection.countDocuments({
    userId: email
  });

  res.send({ count });

});






app.delete("/cart/:email/:productId", async (req, res) => {

  const { email, productId } = req.params;

  try {

    await cartCollection.deleteOne({
      userId: email,
      productId
    });

    res.send({ success: true });

  } catch (error) {
    res.status(500).send({ message: "Delete Failed" });
  }
});

const wishlistCollection = database.collection("wishlist");



app.post("/wishlist", async (req, res) => {
  const wishlistItem = req.body;

  // Prevent duplicate
  const exists = await wishlistCollection.findOne({
    userId: wishlistItem.userId,
    productId: wishlistItem.productId,
  });

  if (exists) return res.send({ success: false, message: "Already in Wishlist" });

  const result = await wishlistCollection.insertOne(wishlistItem);
  res.send({ success: true, data: result });
});

app.get("/wishlist/:email", async(req,res)=>{
  const result = await wishlistCollection.find({
    userId: req.params.email
  }).toArray();

  res.send(result);
});

app.delete("/wishlist/:id", async(req,res)=>{
  await wishlistCollection.deleteOne({
    _id: new ObjectId(req.params.id)
  });

  res.send({success:true});
});


app.get("/wishlist-count/:email", async (req, res) => {

  const count = await wishlistCollection.countDocuments({
    userId: req.params.email
  });

  res.send({ count });
});



app.post('/create-payment-intent', async (req, res) => {

 const { userEmail, shippingAddress } = req.body;

 const cartItems = await cartCollection.find({
   userId: userEmail
 }).toArray();

 const amountDes = cartItems.reduce(
   (sum, item) => sum + item.price * item.quantity,
   0
 );

 const totalAmount = Math.round(amountDes);

 const order = {

   userEmail,
   items: cartItems,
   shippingAddress,   // ⭐ ADD THIS
   totalAmount,
   status: "pending",
   createdAt: new Date()

 };

 const orderResult = await orderCollection.insertOne(order);

 const orderId = orderResult.insertedId;

 const paymentIntent = await stripe.paymentIntents.create({

   amount: totalAmount * 100,
   currency: "usd",

   metadata: {
     orderId: orderId.toString(),
     userEmail
   }

 });

 res.send({
   clientSecret: paymentIntent.client_secret,
   orderId
 });

});

app.patch("/payment-success", async (req, res) => {
  const { orderId, transactionId, userEmail } = req.body;

  await orderCollection.updateOne(
    { _id: new ObjectId(orderId) },
    {
      $set: {
        status: "paid",
        transactionId,
        paidAt: new Date()
      }
    }
  );

  await cartCollection.deleteMany({ userId: userEmail });

  res.send({ success: true });
});


app.post("/users", async (req, res) => {
  const user = req.body;

  const result = await userCollection.insertOne(user);

  res.send(result);
});

app.get("/users",verifyToken,verifyAdmin, async (req, res) => {
  const users = await userCollection.find().toArray();
  res.send(users);
});


// Make Admin
app.patch("/users/:id",verifyToken,verifyAdmin, async (req, res) => {
  const id = req.params.id;

  const result = await userCollection.updateOne(
    { _id: new ObjectId(id) },
    {
      $set: {
        role: "admin",
      },
    }
  );

  res.send(result);
});

app.delete("/users/:id",verifyToken,verifyAdmin, async (req, res) => {
  const id = req.params.id;

  const result = await userCollection.deleteOne({
    _id: new ObjectId(id),
  });

  res.send(result);
});
app.get("/user-role/:email", async (req, res) => {
  const email = req.params.email;

  const user = await userCollection.findOne({ email });

  res.send({ role: user?.role || "user" });
});


app.get("/orders/:email", verifyToken, async (req, res) => {

  const email = req.params.email;

  const result = await orderCollection
    .find({ userEmail: email })
    .sort({ createdAt: -1 })
    .toArray();

  res.send(result);

});



app.get("/orders", verifyToken, verifyAdmin, async (req, res) => {

  try {

    const orders = await orderCollection
      .find()
      .sort({ createdAt: -1 })
      .toArray();

    res.send(orders);

  } catch (error) {
    res.status(500).send({ message: "Order load failed" });
  }

});
app.patch("/orders/:id/status", verifyToken, verifyAdmin, async (req, res) => {

  try {

    const id = req.params.id;
    const { status } = req.body;

    await orderCollection.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          status
        }
      }
    );

    res.send({ success: true });

  } catch (error) {
    res.status(500).send({ message: "Status update failed" });
  }

});





app.post("/jwt", async (req, res) => {

    const { email } = req.body;

    const user = await userCollection.findOne({ email });
console.log(user)
    if (!user) return res.status(401).send("User not found");
console.log(user)
    const token = jwt.sign(
        {
            email: user.email,
            role: user.role
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );
console.log('token',token)
    res.cookie("accessToken", token, {
        httpOnly: true,
        secure:true,
        sameSite: "none",
    });

    res.send(token);
});

   
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
   
  }
}
run().catch(console.dir);

const nodemailer = require("nodemailer");

app.post("/subscribe", async (req, res) => {
  const { email } = req.body;

  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: email,
      subject: "Subscription Confirmation - EasyMart",
      html: `
        <h2>Thank you for subscribing ❤️</h2>
        <p>You will receive latest grocery offers.</p>
      `,
    };

    await transporter.sendMail(mailOptions);

    res.send({ success: true });

  } catch (error) {
    res.status(500).send({ success: false });
  }
});


app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});
